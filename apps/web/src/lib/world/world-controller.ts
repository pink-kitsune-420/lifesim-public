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

/** Metres a second on foot: a brisk walk out of doors, an easy one in a room. */
const STREET_WALK = 2.05;
/** Standing at a table this long, people put their hands on it. */
const LEANS_AFTER_S = 2.5;
const ROOM_WALK = 1.6;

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
const NOSE = 0.4;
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
const byOf = (ride: Riding): GoingBy | undefined => (aloftRide(ride.state) ? 'craft' : ride.spec.by);
interface OutsideState {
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
const outward = (at: HandsAt, left: number): HandsAt => {
  const go = (p?: { x: number; y: number; z: number }) => p && { x: p.x, y: p.y * (0.55 + 0.45 * left), z: p.z + 0.16 * Math.sin(left * Math.PI) };
  return { left: go(at.left), right: go(at.right) } as HandsAt;
};
const HANDS_ON_CART: HandsAt = { left: { x: 0.22, y: 0.96, z: 0.4 }, right: { x: -0.22, y: 0.96, z: 0.4 } };

/** Pick up the saved spot, the first time anything asks where this life is standing. */
function openOutside(game: Game): OutsideState {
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

const round = (n: number) => Math.round(n * 100) / 100;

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
const THIN = 0.62;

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

function clamp(n: number, lo: number, hi: number): number {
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
const stampOf = (f: { id: string; def?: unknown }): string => {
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
const middleOf = (zone: InteriorZone): number => (zone.flights.length ? (zone.bounds.minX + zone.bounds.maxX) / 2 : 0);

/** Room geometry that click-to-walk plans around: the layout's own furniture plus everything the plan added. */
function walkSpace(zone: InteriorZone): GarmentSpace {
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
const TALK_GAP = 1.15;

/** What someone does with their hands while standing at an animal or a bed. */
const TENDING = new Set(['petting', 'petting-low', 'gardening', 'watering', 'chopping', 'sawing', 'chainsawing', 'hammering']);

/** The longest piece of time, in seconds, walked in one go. */
const PIECE_S = 0.05;

export class WorldController {
  readonly game: Game;
  private zone!: InteriorZone;
  private player: WorldActorState;
  private readonly residents: Residents;
  private readonly herd: AnimalsAround;
  private readonly wild = new Wildlife();
  private readonly fish = new SeaLife();
  /** Kneeling or reaching to an animal, for this many more seconds. */
  private tending: { id: string; left: number } | null = null;
  /** Something hands-on: where it's done, and how much longer to wait for the player to walk there. */
  private acting: { perch: Perch; motion: string; wait: number } | null = null;
  private talkingTo: string | null = null;
  private actPlace: ActPlace | null = null;
  private companions = new Map<string, WorldActorState>();
  private peers = new Map<string, WorldActorState>();
  private walkWaypoints: { x: number; z: number }[] = [];
  private portalCooldownSec = 0;
  private zoneKey = '';
  /** The room without what was put on its tables, and what that was worked out from. */
  private bare: { zone: InteriorZone; ground: unknown; items: unknown } | null = null;
  private readonly outside: OutsideState;
  /** Game minutes per second of movement, and whether the game's own clock is counting them. */
  private clock = { minutesPerSecond: 0.2, running: true };
  private things: { key: unknown[]; list: LooseThing[] } | null = null;
  private lastSyncVersion: number | undefined = undefined;
  private lastSyncInteriorMode: string = '';
  private lastRefreshMs = -Infinity;
  private lastOutsideScan: {
    x: number;
    y: number;
    z: number;
    atMs: number;
    zoneId: string;
    version: number;
    interiorMode: string;
  } | null = null;
  private readonly height: Height;
  private vault: VaultState | null = null;
  get vaulting(): boolean {
    return !!this.vault;
  }
  /** Whether they can go out of their depth, looked up now and then, and what was last said about it. */
  private swim: { can: Swim; dive: Dive; age: number; hushed: number; warned: boolean; gasping: boolean } = {
    can: { speed: 1, reason: null },
    dive: { seconds: 35, metres: 6, breath: null, reason: null },
    gasping: false,
    age: Infinity,
    hushed: 0,
    warned: false,
  };
  /** Went under: the shore they were washed up on is where they are now, until the game has heard. */
  washedUp = false;
  /** Where the last step ended, to tell walking from being put somewhere else. */
  private stepped = { zone: '', x: 0, z: 0 };

  constructor(game: Game, initialWearMode = 'clothed') {
    this.game = game;
    this.residents = new Residents(game);
    this.herd = new AnimalsAround(game);
    this.height = new Height(game);
    this.player = {
      id: game.player.id,
      name: game.player.name,
      kind: 'player',
      roomId: 'living',
      x: 0,
      y: 0,
      z: 0,
      yawRad: 0,
      posture: 'stand',
      locomotion: 'idle',
      wearMode: initialWearMode,
      pronouns: game.player.pronouns,
    };
    this.outside = openOutside(game);
    this.outside.controller = this;
    const { inside } = this.outside;
    this.syncFromGame(true);
    if (!inside && !this.outside.active) {
      // Others may have begun at this very spot.
      const nth = game.players().indexOf(game.player.id);
      if (nth > 0) Object.assign(this.player, this.zone.clampPosition(this.player.x + (nth % 2 ? 0.9 : -0.9) * Math.ceil(nth / 2), this.player.z));
    }
    if (this.outside.active) {
      if (!worldPositionOf(game.world) && !this.outside.ride) {
        const curRoom = currentRoomOf(game, game.player.location)?.id;
        const bAt = this.outside.open.buildingAt(this.player.x, this.player.z, this.player.y);
        if (curRoom && bAt?.room.placeId === game.player.location && bAt.room.roomId !== curRoom) {
          this.walkIntoBuildingRoom(game.player.location, curRoom);
        }
      }
      if (this.weightless) this.setAdrift(this.outside.up);
      else if (this.outside.deep) this.height.dive(this.groundAt(this.player.x, this.player.z) + this.outside.up);
      else if (this.outside.tree && this.climbTree(this.outside.tree, this.outside.up)) this.height.place(this.player.y);
      else if (this.outside.up || this.outside.flying)
        this.height.place(this.groundAt(this.player.x, this.player.z), this.outside.up, this.outside.flying);
      else this.height.place(this.restAt(this.player.x, this.player.z));
      if (this.outside.ride?.spec.deck) this.standAboard();
      this.showHeight();
    }
    // Carry on from the same spot, unless something in the game has put the player elsewhere since.
    if (inside && !this.outside.active && inside.zoneId === this.zone.zoneId && (inside.spotId ?? this.player.spotId) === this.player.spotId) {
      const at = this.zone.clampPosition(inside.x, inside.z);
      if (Math.hypot(at.x - this.player.x, at.z - this.player.z) > 0.6) this.player.posture = 'stand';
      Object.assign(this.player, at, { yawRad: inside.yawRad });
      this.height.place(this.groundAt(at.x, at.z));
      this.showHeight();
      this.noteInside();
    }
  }

  /** Out where there is nothing to stand on. */
  readonly loose = new Loose();
  /** The air ran out: they are inside again already, and the game has yet to hear. */
  hauledIn = false;
  private suit = { age: Infinity, minutes: null as number | null, warned: 1, jet: 1.2 };
  get weightless(): boolean {
    return this.outside.active && !this.outside.ride && this.outside.open.isVoid(this.outside.x, this.outside.z);
  }

  /** Out in open space in a skiff: which world is near, or null. */
  get space(): Space | null {
    return this.outside.active ? skyOf(this.game.world, this.game.player.id) : null;
  }
  /** Out there with nothing round them. The game has to bring them back. */
  get lostInSpace(): boolean {
    return this.game.player.location === OPEN_SPACE && !this.outside.ride;
  }
  private floating: { key: unknown[]; around: SpaceAround | null } | null = null;
  /** What floats about out there. */
  private around(): SpaceAround | null {
    const { space } = this;
    if (!space) return null;
    const { world } = this.game;
    const key = [
      world.characters[this.game.player.id]!.flags.space,
      world.flags.driftersTaken,
      Math.floor(world.time / 1440),
      this.outside.open.version,
    ];
    if (!this.floating || key.some((k, i) => k !== this.floating!.key[i])) {
      const port = portsOf(this.game).find((p) => p.id === space.near) ?? null;
      this.floating = { key, around: spaceAround(world, port, space) };
    }
    return this.floating.around;
  }
  /** At the controls of something that could go on up, and high enough to do it. */
  get canLeaveAir(): boolean {
    const ride = this.getHelm();
    if (ride?.spec.air?.kind !== 'skiff' || !aloftRide(ride.state) || this.space) return false;
    const { x, z, y } = ride.state;
    return y! - this.groundAt(x, z) > ride.spec.air.ceiling * THIN && !whyNoSpace(this.game, this.game.player.id);
  }
  /** Out of the air, once the game has moved them there: still rising, a little way from the middle. */
  enterSpace(): void {
    const { ride } = this.outside;
    const at = spaceMiddle(this.game.world);
    if (!ride || !at) return;
    // Two who come up together come out side by side.
    const nth = this.game.players().indexOf(this.game.player.id);
    this.setDown(ride, { x: at.x + (nth % 2 ? -1 : 1) * Math.ceil(nth / 2) * 9, z: at.z, y: COMES_OUT - 6, vy: 3.5, speed: 5 });
  }
  /** Back into it, high over a pad with room on it, if they have a skiff to come down in. */
  leaveSpace(port: PortDef): void {
    const { ride, open } = this.outside;
    const at = worldMapChunkDb.districtWorldCoords(this.game.world, port.district);
    if (!ride || !at) return;
    open.refresh();
    const pads = open.chunk(at.cx, at.cy).moorings.filter((m) => m.what === 'skiff');
    const mean = (of: 'x' | 'z') => pads.reduce((sum, m) => sum + m[of], 0) / pads.length;
    const mid = pads.length ? { x: mean('x'), z: mean('z') } : { x: (at.cx + 0.5) * CHUNK_METRES, z: (at.cy + 0.5) * CHUNK_METRES };
    const yawRad = pads[0]?.yaw ?? 0;
    const over = (p: { x: number; z: number }) =>
      this.setDown(ride, { ...p, y: open.groundAt(p.x, p.z) + ride.spec.air!.ceiling * 0.85, vy: -4, speed: 0, yawRad });
    over(mid);
    // Now that what stands there is known: straight above somewhere with room to come down.
    this.getLooseThings();
    const { radius, d } = ride.spec;
    const spots = [0, 3, 6, 9, 12, 16, 20].flatMap((r) => Array.from({ length: r ? 12 : 1 }, (_, i) => ({ x: mid.x + Math.sin((i * Math.PI) / 6) * r, z: mid.z + Math.cos((i * Math.PI) / 6) * r }))); // prettier-ignore
    const free = spots.find((p) => !open.noLanding(p.x, p.z, yawRad, radius + 0.5, d));
    if (free) over(free);
  }
  /** A guest, along with whoever has the controls. */
  goAlong(): void {
    const { ride } = this.outside;
    if (ride) this.setDown(ride, {});
  }
  private setDown(ride: Riding, state: Partial<RideState>): void {
    const { y, ...rest } = state;
    ride.state = { ...ride.state, slide: 0, bank: 0, ...rest, ...(y === undefined ? {} : { y, spin: 1 }) };
    const { x, z, yawRad } = ride.state;
    // Aboard something that has gone elsewhere, and not left behind by it.
    Object.assign(this.outside, { placeId: this.game.player.location, active: true, inside: null, x, z, yawRad, up: 0, legs: {} });
    this.things = null;
    this.floating = null;
    this.syncFromGame(true);
  }
  /** Minutes of air left in the suit, or null for whoever needs none. */
  get airLeft(): number | null {
    const { minutes } = this.suit;
    return minutes === null ? null : Math.max(0, minutes - this.legSoFar(SPACEWALK).min);
  }
  /** Hanging at a height, going nowhere. */
  private setAdrift(y: number): void {
    this.loose.halt();
    this.loose.line = this.outside.line;
    this.height.place(y);
    this.suit.age = Infinity;
  }
  /** Take hold of the line, or let go of it. */
  setLine(on: boolean): void {
    this.outside.line = this.loose.line = on;
  }
  /** Back along the line to the lock, round whatever is in the way. */
  reelIn(): boolean {
    const { open } = this.outside;
    const lock = lockOf(open, this.game.player.location);
    const ship = hullAt(open, this.game.player.location);
    const way = lock && ship && wayRound(open, { ...this.player }, { x: lock.x, y: lock.y, z: lock.z + lock.way * 0.5 }, ship);
    if (!way) return false;
    this.walkWaypoints = [];
    this.loose.course = way;
    this.loose.homeward = true;
    return true;
  }
  /** The heading that has the ship behind them, out in open space. */
  getClearView(): number | null {
    const ship = this.weightless ? hullAt(this.outside.open, this.game.player.location) : null;
    return ship && clearView(ship, this.player);
  }
  /** How far back it is to the lock. */
  getDoorHome(): number | null {
    const lock = lockOf(this.outside.open, this.game.player.location);
    return lock && Math.max(0.5, Math.hypot(lock.x - this.player.x, lock.y - this.player.y, lock.z - this.player.z));
  }
  /** What there is to go to out there, and how far off each of them is from a hand. */
  getOutThere(): (OutThere & { far: number })[] {
    const near = this.around()?.drifter;
    if (near && this.outside.ride) {
      const { x, y = 0, z } = this.outside.ride.state;
      return [{ ...near, far: Math.max(0, Math.hypot(near.x - x, near.y - y - 1, near.z - z) - HOOK_M) }];
    }
    if (!this.weightless) return [];
    return outThere(this.game, this.outside.open, this.game.player.location).map((t) => ({ ...t, far: handsFrom(this.player, t) }));
  }
  /** Arrows, and the line from a belt to the lock: whatever is long, thin and in the air. */
  getRods(): Rod[] {
    const rods = this.fx.rods();
    const line = this.getLine();
    if (!line) return rods;
    const pts = lineOf(line.from, line.to, this.loose.seconds);
    return [...rods, ...pts.slice(1).map((b, i): Rod => ({ a: pts[i]!, b, r: 0.012, c: i % 2 ? '#f2b56b' : '#e8873a' }))];
  }
  /** Somebody busy drawing on a wall: they stand still and face it. `left` once they have walked off. */
  atWall: { yaw: number; x: number; z: number; motion: string; left?: true } | null = null;
  /** What they have drawn so far. */
  draft: ShownDrawing | null = null;
  /** Where the town's own drawings are. */
  readonly townWalls = new TownWalls(() => this.game.world);
  private readonly seenDrawings = new SeenDrawings(this.townWalls);
  /** What people have drawn on the walls round here. */
  getDrawings(): readonly ShownDrawing[] {
    return this.outside.active ? this.seenDrawings.of(this.game, this.outside.open, this.player, this.draft) : [];
  }
  private stepAtWall(dt: number, moving: boolean): void {
    const at = this.atWall;
    const me = this.player;
    if (!at) return;
    if (!this.outside.active || this.outside.ride || this.swimming || moving || Math.hypot(me.x - at.x, me.z - at.z) > 0.8) {
      at.left = true;
      if (me.motion === at.motion) me.motion = undefined;
      return;
    }
    me.motion = at.motion;
    me.yawRad = stepShortestAngleYaw(me.yawRad, at.yaw, 7 * dt).yawRad;
  }
  /** Stop facing the wall. */
  leaveWall(): void {
    if (this.atWall && this.player.motion === this.atWall.motion) this.player.motion = undefined;
    this.atWall = null;
    this.draft = null;
  }
  private readonly seenStains = new SeenStains();
  private readonly seenPuddles = new SeenPuddles();
  private lying: { puddles: readonly ShownStain[]; stains: readonly ShownStain[]; all: readonly ShownStain[] } | null = null;
  /** What has been spilled round here, and the puddles under it. */
  getStains(): readonly ShownStain[] {
    const stains = this.seenStains.of(this.game, this);
    if (!this.outside.active || this.diving) return stains;
    const puddles = this.seenPuddles.of(this.game, this.outside.open, this.player);
    if (!puddles.length) return stains;
    if (this.lying?.puddles !== puddles || this.lying.stains !== stains) this.lying = { puddles, stains, all: [...puddles, ...stains] };
    return this.lying.all;
  }

  private readonly balance = new Balance();
  /** Flat on the ground after a slip: for how much longer, and how fast they are still sliding. */
  private floored: { left: number; vx: number; vz: number } | null = null;
  private fell: Slip | null = null;
  /** A slip the game has not heard about yet, once. */
  takeSlip(): Slip | null {
    const { fell } = this;
    this.fell = null;
    return fell;
  }
  /** How well the ground holds where the player is. */
  getFooting(): Footing {
    const street = this.outside.active;
    if (this.height.aloft || this.swimming || this.diving || this.weightless || this.airborne || this.outside.ride?.spec.by) return FIRM;
    if (street && this.outside.up > 0.05) return FIRM;
    return footingAt(this.game, street ? this.outside.open : null, this.player.x, this.player.z, this.player.roomId);
  }
  private goDown(slip: Slip, vx: number, vz: number): void {
    this.fell = slip;
    // The feet go on, and the rest of them doesn't.
    this.layFlat(1.7, vx, vz, (h) => ({ x: vx * (1.5 - h), y: 0, z: vz * (1.5 - h) }));
  }
  /** Down on the ground: as a body that falls where the world has that, and otherwise just there for so many seconds. */
  private layFlat(left: number, vx: number, vz: number, flung: Flung): void {
    this.walkWaypoints = [];
    if (this.outside.tumbles.fall(this.player, flung)) return;
    this.floored = { left, vx, vz };
    Object.assign(this.player, { posture: 'lie' as const, motion: 'fallen', locomotion: 'idle' as const });
  }
  /** Who was knocked about, for the game to hear of, once. */
  takeKnocks(): Knocked[] {
    return this.outside.tumbles.take();
  }
  /** Landed on their feet, too fast for their knees. */
  private crumples(): Flung {
    const [s, c] = [Math.sin(this.player.yawRad), Math.cos(this.player.yawRad)];
    return (h) => ({ x: s * 1.6 * h, y: -2.5 * Math.min(1, h), z: c * 1.6 * h });
  }
  /** Sliding to a stop, getting their breath back, getting up. True while they are down. */
  private stepFloored(dt: number): boolean {
    const { floored: f, player: me } = this;
    if (!f) return false;
    f.left -= dt;
    if (f.left <= 0 || this.duel) {
      this.floored = null;
      if (me.motion === 'fallen' && !this.duel) Object.assign(me, { posture: 'stand' as const, motion: undefined });
      return false;
    }
    const street = this.outside.active;
    const [x, z] = [me.x + f.vx * dt, me.z + f.vz * dt];
    const at = street ? this.outside.open.slide(me.x, me.z, x, z, this.playerRadius()) : this.zone.clampPosition(x, z, this.playerRadius());
    Object.assign(me, {
      x: at.x,
      z: at.z,
      vx: 0,
      vz: 0,
      speedMps: 0,
      distanceDeltaM: 0,
      forwardSpeedMps: 0,
      strafeSpeedMps: 0,
      angularVelRadPerSec: 0,
    });
    if (street) Object.assign(this.outside, { x: at.x, z: at.z });
    const slow = Math.exp(-dt * 3.2);
    f.vx *= slow;
    f.vz *= slow;
    return true;
  }
  private splashed = 0;
  /** Water thrown up by whatever goes through a puddle. */
  private stepPuddle(dt: number, metres: number, speed: number, wide: number): void {
    this.splashed += metres;
    if (this.splashed < (wide > 1 ? 0.9 : 0.6)) return;
    this.splashed = 0;
    const { x, z } = this.player;
    if (speed > 2.4) this.fx.add('splash', { x, y: 0.05, z }, undefined, '#cfe3ee', Math.min(1.6, 0.35 + wide * 0.3 + speed * 0.05));
    else if (dt > 0) this.fx.add('ripple', { x, y: 0.035, z }, undefined, '#eaf6fb', 0.5);
  }
  /** For the views where you choose: straight to within reach of something, off the line if it won't stretch. */
  goBeside(id: string): void {
    const t = this.getOutThere().find((o) => o.id === id);
    if (!t) return;
    const { open, ride } = this.outside;
    if (ride && this.space) {
      this.setDown(ride, { x: t.x - 6, z: t.z, y: t.y - 1, vy: 0, speed: 0 });
      return;
    }
    const lock = lockOf(open, this.game.player.location);
    for (const r of [1.4, 1.9])
      for (let i = 0; i < 24; i++)
        for (const up of [0, 0.7, -0.7]) {
          const a = (i / 24) * Math.PI * 2;
          const at = { x: t.x + Math.sin(a) * r * Math.cos(up), y: t.y - 1 + Math.sin(up) * r, z: t.z + Math.cos(a) * r * Math.cos(up) };
          if (open.blocked(at.x, at.z, SUIT_R, at.y, 'float') || handsFrom(at, t) > REACH_M) continue;
          this.travelled(SPACEWALK, t.far / 1.4, t.far);
          if (lock && Math.hypot(at.x - lock.x, at.y - lock.y, at.z - lock.z) > TETHER_M) this.setLine(false);
          Object.assign(this.player, at, { yawRad: a + Math.PI });
          Object.assign(this.outside, { x: at.x, z: at.z, up: at.y, yawRad: a + Math.PI });
          this.loose.halt();
          this.height.y = at.y;
          return;
        }
  }
  /** Where the line runs, for the views to draw; null when nobody is on one. */
  getLine(): { from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number } } | null {
    if (!this.weightless || !this.loose.line) return null;
    const lock = lockOf(this.outside.open, this.game.player.location);
    const { x, y, z } = this.player;
    return lock && { from: { x: lock.x + 1.1, y: lock.y + 1.6, z: lock.z - lock.way * 0.9 }, to: { x, y: y + 1, z } };
  }

  private stepAdrift(dt: number, input: WorldMoveInput): { moved: boolean; portalTriggered: null } {
    const { player, outside, loose, suit } = this;
    if ((suit.age += dt) > 1) {
      suit.age = 0;
      suit.minutes = suitOf(this.game, player.id)?.minutes ?? null;
      suit.jet = jetOf(this.game, player.id);
    }
    const [mx, mz] = [input.moveX ?? 0, input.moveZ ?? 0];
    const push = { x: mx, z: mz, rise: input.rise ?? 0, steady: !!input.sprint || !!input.steady };
    // Somewhere that was pointed at: go there and stop.
    const to = this.walkWaypoints.at(-1);
    if (to && !loose.homeward) loose.course = [{ x: to.x, y: player.y, z: to.z }];
    this.walkWaypoints = [];
    const at = { x: player.x, y: this.height.y, z: player.z };
    const was = { ...at };
    loose.step(dt, outside.open, at, push, suit.jet * (input.sprint ? 1.5 : 1), lockOf(outside.open, this.game.player.location));
    if (loose.notice) {
      this.height.notice = loose.notice;
      loose.notice = null;
    }
    this.height.y = at.y;
    const flat = Math.hypot(at.x - was.x, at.z - was.z);
    const all = Math.hypot(flat, at.y - was.y);
    const turn = (yaw: number, rate: number) => {
      const t = stepShortestAngleYaw(player.yawRad, yaw, rate * dt);
      player.yawRad = t.yawRad;
    };
    if (input.strafeMode && Number.isFinite(input.facingYawRad)) turn(input.facingYawRad!, 9);
    else if (Math.hypot(mx, mz) > 0.05) turn(Math.atan2(mx, mz), 2.6);
    else if (loose.course[0] && flat > 1e-4) turn(Math.atan2(at.x - was.x, at.z - was.z), 2.2);
    const pushing = Math.hypot(mx, mz, push.rise) > 0.05 || loose.course.length > 0;
    // Leaning into it, more the faster they go; upright again when they hang still.
    const lean = Math.min(0.75, (flat / Math.max(dt, 1e-4)) * 0.3) * (pushing ? 1 : 0.6);
    Object.assign(player, at, {
      posture: 'stand' as const,
      locomotion: 'idle' as const,
      motion: 'drifting',
      pitchRad: lean,
      vx: loose.vx,
      vz: loose.vz,
      speedMps: loose.speed,
      distanceDeltaM: all,
      floorY: undefined,
      water: undefined,
    });
    Object.assign(outside, { x: at.x, z: at.z, yawRad: player.yawRad, up: at.y, flying: false, deep: 0 });
    this.stepped = { zone: this.zone.zoneId, x: at.x, z: at.z };
    this.travelled(SPACEWALK, dt, all);
    this.warnOfAir();
    return { moved: all > 1e-5 || pushing || loose.line, portalTriggered: null };
  }
  private warnOfAir(): void {
    const left = this.airLeft;
    if (left === null || this.suit.age) return;
    const share = left / TANK;
    if (share <= 0) {
      this.goInside();
      this.hauledIn = true;
    } else if (share < 0.1 && this.suit.warned > 0.1) {
      this.suit.warned = 0.1;
      this.height.notice = 'The needle is nearly flat. Go in. Now.';
    } else if (share < 0.25 && this.suit.warned > 0.25) {
      this.suit.warned = 0.25;
      this.height.notice = 'A quarter of your air left. Time to think about the lock.';
    } else if (share > 0.5) this.suit.warned = 1;
  }

  private climbing: TreeClimb | null = null;
  private ladder: FrameClimb | null = null;
  private ladderGoal: number | null = null;
  private lineClimb: LineClimb | null = null;
  private lineClimbGoal: number | null = null;
  private pendingLineHazard: { kind: 'shock' | 'fall'; metres: number } | null = null;
  private pendingFall: number | null = null;
  /** Lost their hold, and not landed yet. */
  private tumbling = false;
  /** The ladder or scaffold the player is climbing, or null. */
  get onLadder(): { id: string; kind: 'ladder' | 'scaffold'; up: number; top: number } | null {
    const l = this.ladder;
    return l && { id: l.spec.id, kind: l.spec.kind, up: l.up, top: l.top };
  }
  climbLadder(spec: LadderSpec): boolean {
    const { outside, player } = this;
    if (!outside.active || outside.ride || this.duel || this.swimming || this.climbing) return false;
    if (!canClimbNarrowAccess(this.playerProfile())) {
      this.height.notice = 'This ladder is too narrow for your body.';
      return false;
    }
    this.ladder = FrameClimb.on(spec, this.height.y);
    this.ladderGoal = null;
    this.walkWaypoints = [];
    this.tending = null;
    Object.assign(player, { posture: 'stand' as const, locomotion: 'idle' as const, vx: 0, vz: 0, speedMps: 0 });
    this.putOnLadder(this.ladder);
    return true;
  }
  climbLadderBy(metres: number): void {
    const l = this.ladder;
    if (l) this.ladderGoal = Math.max(0, Math.min(l.top, metres === -Infinity ? 0 : metres === Infinity ? l.top : l.up + metres));
  }
  leaveLadder(to?: { x: number; z: number; y: number }): void {
    const l = this.ladder;
    if (!l) return;
    this.ladder = null;
    this.ladderGoal = null;
    const at = to ?? { x: l.spec.x, z: l.spec.z, y: l.spec.y0 + l.up };
    const free = this.outside.open.nearestFree(at.x, at.z, 0.34);
    const land = this.outside.open.blocked(at.x, at.z, 0.34, at.y, 'foot') ? free : { x: at.x, z: at.z };
    Object.assign(this.player, land);
    Object.assign(this.outside, land);
    this.height.place(at.y);
    if (this.player.motion === 'climbing' || this.player.motion === 'perched') this.player.motion = undefined;
    this.showHeight();
  }
  private putOnLadder(l: FrameClimb): void {
    const { player, outside } = this;
    const at = l.body();
    this.height.place(at.y);
    Object.assign(player, at, { floorY: this.groundAt(at.x, at.z), water: undefined, pitchRad: undefined });
    player.motion = l.going ? 'climbing' : 'perched';
    Object.assign(outside, { x: at.x, z: at.z, yawRad: at.yawRad, up: at.y - this.groundAt(at.x, at.z), flying: false, deep: 0 });
    this.stepped = { zone: this.zone.zoneId, x: at.x, z: at.z };
  }
  private stepLadder(dt: number, input: WorldMoveInput): { moved: boolean } | null {
    const l = this.ladder;
    if (!l) return null;
    if (!this.outside.active || this.outside.ride) {
      this.leaveLadder();
      return null;
    }
    const side = Math.abs((input.moveX ?? 0) * Math.cos(l.spec.faceYaw) - (input.moveZ ?? 0) * Math.sin(l.spec.faceYaw));
    if (side > 0.35) {
      const deck = l.deckNear();
      if (deck) {
        this.leaveLadder(deck);
        return { moved: true };
      }
    }
    const pressed = clamp(input.rise || (Math.abs(input.ahead ?? 0) > 0.25 ? input.ahead! : 0), -1, 1);
    if (pressed) this.ladderGoal = null;
    let go = pressed;
    if (!go && this.ladderGoal !== null) {
      const left = this.ladderGoal - l.up;
      if (Math.abs(left) < 0.04) this.ladderGoal = null;
      else go = Math.sign(left);
    }
    const was = l.up;
    const end = l.step(dt, go);
    if (end === 'top') {
      this.leaveLadder(l.spec.topAt);
      return { moved: true };
    }
    if (end === 'bottom') {
      this.leaveLadder(l.spec.bottomAt);
      return { moved: true };
    }
    Object.assign(this.player, {
      locomotion: 'idle' as const,
      vx: 0,
      vz: 0,
      speedMps: 0,
      distanceDeltaM: Math.abs(l.up - was),
      forwardSpeedMps: 0,
      strafeSpeedMps: 0,
      angularVelRadPerSec: 0,
    });
    this.putOnLadder(l);
    return { moved: l.going };
  }
  /** Drop height (metres) from a hard building fall, returned once. */
  takeFall(): number | null {
    const drop = this.pendingFall;
    this.pendingFall = null;
    return drop;
  }
  /** Shock or fall hazard from a utility pole or live wire, returned once. */
  takeLineHazard(): { kind: 'shock' | 'fall'; metres: number } | null {
    const h = this.pendingLineHazard;
    this.pendingLineHazard = null;
    return h;
  }
  /** Current state when climbing a utility/telegraph pole or crossing an overhead wire, or null. */
  get onPoleOrLine(): {
    mode: 'pole' | 'wire';
    pole: PoleSpec;
    span: WireSpanSpec | null;
    up: number;
    top: number;
    t: number;
  } | null {
    const lc = this.lineClimb;
    return lc && { mode: lc.mode, pole: lc.pole, span: lc.span, up: lc.up, top: lc.top, t: lc.t };
  }
  climbPole(spec: PoleSpec): boolean {
    const { outside, player } = this;
    if (!outside.active || outside.ride || this.duel || this.swimming || this.climbing || this.ladder || spec.down) return false;
    this.lineClimb = LineClimb.onPole(spec, this.height.y);
    this.lineClimbGoal = null;
    this.walkWaypoints = [];
    this.tending = null;
    Object.assign(player, { posture: 'stand' as const, locomotion: 'idle' as const, vx: 0, vz: 0, speedMps: 0 });
    this.putOnLineClimb(this.lineClimb);
    return true;
  }
  climbPoleBy(metres: number): void {
    const lc = this.lineClimb;
    if (!lc) return;
    if (lc.mode === 'wire') {
      this.lineClimbGoal = metres === 0 ? 0.5 : metres > 0 ? 1 : 0;
      return;
    }
    this.lineClimbGoal = Math.max(0, Math.min(lc.top, metres === -Infinity ? 0 : metres === Infinity ? lc.top : lc.up + metres));
  }
  crossWire(spanId: string): boolean {
    const lc = this.lineClimb;
    if (!lc || lc.mode !== 'pole') return false;
    const span = this.outside.open.wireSpansForPole(lc.pole.id).find((s) => s.id === spanId);
    if (!span || span.down) return false;
    if (span.kind === 'power' && !cutIn(this.game.world, span.district)) {
      const metres = Math.max(3, this.player.y - this.groundAt(this.player.x, this.player.z));
      this.pendingLineHazard = { kind: 'shock', metres };
      this.leaveLineClimb(false);
      return false;
    }
    lc.enterSpan(span, lc.pole.id);
    this.lineClimbGoal = null;
    this.putOnLineClimb(lc);
    return true;
  }
  leaveLineClimb(drop = false): void {
    const lc = this.lineClimb;
    if (!lc) return;
    const at = lc.body();
    const gY = this.groundAt(at.x, at.z);
    const heightAbove = Math.max(0, at.y - gY);
    this.lineClimb = null;
    this.lineClimbGoal = null;
    const landX = lc.mode === 'wire' ? at.x : lc.pole.x;
    const landZ = lc.mode === 'wire' ? at.z : lc.pole.z;
    const free = this.outside.open.nearestFree(landX, landZ, 0.36);
    Object.assign(this.player, free);
    Object.assign(this.outside, free);
    this.height.place(drop ? gY : gY);
    if (drop && heightAbove > 2.2) {
      this.pendingLineHazard = { kind: 'fall', metres: heightAbove };
    }
    if (this.player.motion === 'climbing' || this.player.motion === 'perched') this.player.motion = undefined;
    this.showHeight();
  }
  private putOnLineClimb(lc: LineClimb): void {
    const { player, outside } = this;
    const at = lc.body();
    this.height.place(at.y);
    Object.assign(player, at, { floorY: this.groundAt(at.x, at.z), water: undefined, pitchRad: undefined });
    player.motion = lc.going ? 'climbing' : 'perched';
    Object.assign(outside, { x: at.x, z: at.z, yawRad: at.yawRad, up: at.y - this.groundAt(at.x, at.z), flying: false, deep: 0 });
    this.stepped = { zone: this.zone.zoneId, x: at.x, z: at.z };
  }
  private stepLineClimb(dt: number, input: WorldMoveInput): { moved: boolean } | null {
    const lc = this.lineClimb;
    if (!lc) return null;
    if (!this.outside.active || this.outside.ride) {
      this.leaveLineClimb(false);
      return null;
    }
    if (lc.mode === 'pole') {
      const pressed = clamp(input.rise || (Math.abs(input.ahead ?? 0) > 0.25 ? input.ahead! : 0), -1, 1);
      if (pressed) this.lineClimbGoal = null;
      let go = pressed;
      if (!go && this.lineClimbGoal !== null) {
        const left = this.lineClimbGoal - lc.up;
        if (Math.abs(left) < 0.04) this.lineClimbGoal = null;
        else go = Math.sign(left);
      }
      const was = lc.up;
      const end = lc.stepPole(dt, go);
      if (end === 'bottom') {
        this.leaveLineClimb(false);
        return { moved: true };
      }
      Object.assign(this.player, {
        locomotion: 'idle' as const,
        vx: 0,
        vz: 0,
        speedMps: 0,
        distanceDeltaM: Math.abs(lc.up - was),
        forwardSpeedMps: 0,
        strafeSpeedMps: 0,
        angularVelRadPerSec: 0,
      });
      this.putOnLineClimb(lc);
      return { moved: lc.going };
    }
    // Traversing an overhead wire span.
    if (input.jump || (input.rise ?? 0) > 0.5) {
      this.leaveLineClimb(true);
      return { moved: true };
    }
    const s = lc.span!;
    const dx = s.b.x - s.a.x;
    const dz = s.b.z - s.a.z;
    const len = Math.max(1, Math.hypot(dx, dz));
    const tx = dx / len;
    const tz = dz / len;
    const proj = (input.moveX ?? 0) * tx + (input.moveZ ?? 0) * tz;
    const pressed = clamp(Math.abs(proj) > 0.15 ? proj : Math.abs(input.ahead ?? 0) > 0.25 ? input.ahead! : 0, -1, 1);
    if (pressed) this.lineClimbGoal = null;
    let along = pressed;
    if (!along && this.lineClimbGoal !== null) {
      const left = this.lineClimbGoal - lc.t;
      if (Math.abs(left) < 0.015) this.lineClimbGoal = null;
      else along = Math.sign(left);
    }
    const wasT = lc.t;
    const arrived = lc.stepWire(dt, along);
    if (arrived) {
      const targetPole = this.outside.open
        .polesNear(s.poleAId === arrived.arrivedPoleId ? s.a.x : s.b.x, s.poleAId === arrived.arrivedPoleId ? s.a.z : s.b.z, 3)
        .find((p) => p.id === arrived.arrivedPoleId);
      if (targetPole) {
        lc.arriveAtPole(targetPole);
        this.lineClimbGoal = null;
        this.putOnLineClimb(lc);
      } else {
        this.leaveLineClimb(false);
      }
      return { moved: true };
    }
    Object.assign(this.player, {
      locomotion: 'idle' as const,
      vx: 0,
      vz: 0,
      speedMps: 0,
      distanceDeltaM: Math.abs(lc.t - wasT) * len,
      forwardSpeedMps: 0,
      strafeSpeedMps: 0,
      angularVelRadPerSec: 0,
    });
    this.putOnLineClimb(lc);
    return { moved: lc.going };
  }
  /** The tree they are up in, and how high their feet are; null on the ground. */
  get inTree(): { id: string; kind: string; up: number; top: number; busy: boolean } | null {
    const c = this.climbing;
    return c && { id: c.tree.id, kind: c.tree.kind, up: c.up, top: c.top, busy: !!this.tending || c.dangling };
  }
  /** Take hold of a trunk within reach. */
  climbTree(id: string, up = 0): boolean {
    const { outside, player } = this;
    if (!outside.active || outside.ride || this.duel || this.height.aloft || this.swimming) return false;
    const c = TreeClimb.on(this.game, outside.open, id, player, up);
    if (!c) return false;
    this.climbing = c;
    this.walkWaypoints = [];
    this.tending = null;
    Object.assign(player, { posture: 'stand' as const, locomotion: 'idle' as const, vx: 0, vz: 0, speedMps: 0 });
    // Off the ground, so that what they do next is climbing.
    if (!up) c.up = 0.12;
    this.putInTree(c);
    return true;
  }
  private treeGoal: number | null = null;
  /** For buttons: a good step up or down the trunk, or all the way to the ground. */
  climbBy(metres: number): void {
    const c = this.climbing;
    if (c) this.treeGoal = Math.max(0, Math.min(c.top, metres === -Infinity ? 0 : c.up + metres));
  }
  /** Whether they have climbed another metre since this was last asked: the game says if they still have hold. */
  takeClimbed(): { id: string; kind: string; up: number } | null {
    const c = this.climbing;
    return c?.takeMetre() ? { ...c.tree, up: c.up } : null;
  }
  /** They have lost it. On a rope that is a short drop and a fright. */
  loseHold(roped: boolean): void {
    const c = this.climbing;
    if (!c) return;
    this.treeGoal = null;
    this.tending = null;
    if (roped) return c.dangle();
    const at = c.body();
    this.leaveTree();
    // Out from the trunk, and down.
    const free = this.outside.open.nearestFree(at.x + Math.sin(c.side) * 0.35, at.z + Math.cos(c.side) * 0.35, 0.34);
    Object.assign(this.player, free, { motion: 'jumping' });
    Object.assign(this.outside, free);
    this.height.place(this.groundAt(free.x, free.z), c.up);
    this.height.state = 'leap';
    this.tumbling = true;
    this.showHeight();
  }
  private leaveTree(): void {
    this.climbing = null;
    this.treeGoal = null;
    // Kept from here on they are on the ground, whether they got down or fell.
    Object.assign(this.outside, { tree: undefined, up: 0 });
    if (this.player.motion === 'climbing' || this.player.motion === 'perched') this.player.motion = undefined;
  }
  private putInTree(c: TreeClimb): void {
    const { player, outside } = this;
    const at = c.body();
    this.height.place(at.y);
    Object.assign(player, at, { floorY: this.groundAt(at.x, at.z), water: undefined, pitchRad: undefined });
    if (!this.tending) player.motion = c.going ? 'climbing' : 'perched';
    Object.assign(outside, { x: at.x, z: at.z, yawRad: at.yawRad, up: c.up, flying: false, deep: 0, tree: c.tree.id });
    this.stepped = { zone: this.zone.zoneId, x: at.x, z: at.z };
  }
  /** Up and down the trunk. True while they are in the tree. */
  private stepClimb(dt: number, input: WorldMoveInput): { moved: boolean } | null {
    const c = this.climbing;
    if (!c) return null;
    const cut = cutTrees(this.game.world)[c.tree.id];
    // Put somewhere else by the game, or the tree is no longer one to be in.
    if (!this.outside.active || this.outside.ride || (cut && cut.stage !== 'pruned' && !isWholeTree(this.game.world, { cut }))) {
      this.leaveTree();
      return null;
    }
    const pressed = clamp(input.rise || (Math.abs(input.ahead ?? 0) > 0.25 ? input.ahead! : 0), -1, 1);
    if (pressed) this.treeGoal = null;
    let go = pressed;
    if (!go && this.treeGoal !== null) {
      // All the way down is onto the ground.
      const left = this.treeGoal - c.up;
      if (this.treeGoal > 0 && Math.abs(left) < 0.03) this.treeGoal = null;
      else go = this.treeGoal === 0 ? -1 : Math.sign(left);
    }
    if (this.tending) {
      if (pressed) this.tending.left = 0;
      go = 0;
    }
    const was = c.up;
    if (c.step(dt, go)) {
      const at = c.body();
      this.leaveTree();
      const free = this.outside.open.nearestFree(at.x + Math.sin(c.side) * 0.15, at.z + Math.cos(c.side) * 0.15, 0.34);
      Object.assign(this.player, free);
      Object.assign(this.outside, free);
      this.height.place(this.restAt(free.x, free.z));
      this.showHeight();
      return { moved: true };
    }
    Object.assign(this.player, { locomotion: 'idle' as const, vx: 0, vz: 0, speedMps: 0, distanceDeltaM: Math.abs(c.up - was), forwardSpeedMps: 0, strafeSpeedMps: 0, angularVelRadPerSec: 0 }); // prettier-ignore
    this.putInTree(c);
    return { moved: c.going || !!this.tending || c.dangling };
  }

  /** In the air, by jumping or flying. */
  get aloft(): boolean {
    return this.height.aloft;
  }
  get flying(): boolean {
    return this.height.flying;
  }
  /** Something about jumping or flying the player should hear, once. */
  takeNotice(): string | null {
    const { notice } = this.height;
    this.height.notice = null;
    return notice;
  }

  /** How high the feet are after moving to where the player is now. */
  private stepHeight(dt: number, input: AirInput & { sprint?: boolean }, distance: number): boolean {
    const { height, player, outside } = this;
    const open = outside.active ? outside.open : null;
    const was = height.y;
    if (height.flying) this.travelled('fly', dt, distance);
    if (height.diving) {
      const { can, dive } = this.swim;
      const pace = Math.max(1.1, can.speed || 0) * (input.sprint ? 1.3 : 1);
      const now = height.stepUnder(dt, outside.open, player.x, player.z, input.rise ?? 0, pace, dive.metres);
      if (now === 'deepest' && !this.swim.hushed) {
        height.notice = dive.breath ? 'This is as deep as your gear is any good.' : 'Any deeper and your ears would burst.';
        this.swim.hushed = 6;
      } else if (now === 'up') this.fx.add('ripple', { x: player.x, y: 0.04, z: player.z }, undefined, undefined, 1.4);
      this.showHeight();
      return Math.abs(height.y - was) > 1e-3;
    }
    const indoorFloor = open ? 0 : (findClimbSurface(this.zone.colliders, player.x, player.z, height.y, 0.34) ?? this.groundAt(player.x, player.z));
    if (height.step(dt, open, player.x, player.z, input.rise ?? 0, this.legSoFar('fly').min, indoorFloor)) {
      const { x, z } = player;
      this.fx.add('splash', { x, y: 0.05, z }, undefined, undefined, Math.min(1.6, 0.5 + open!.sinkAt(x, z)));
      if (this.byNow() === 'wade' && open!.blocked(x, z, 0.34, undefined, 'wade')) {
        Object.assign(player, outside.open.nearestFree(x, z, 0.34, 'wade'));
        height.place(this.restAt(player.x, player.z));
        height.notice = `You splash down and struggle back to where you can stand. ${this.swim.can.reason}`;
      }
    }
    this.showHeight();
    return Math.abs(height.y - was) > 1e-3;
  }

  private showHeight(): void {
    const { height, player, outside } = this;
    const ground = this.groundAt(player.x, player.z);
    player.y = height.y;
    const floor = height.diving
      ? outside.open.bedAt(player.x, player.z, height.y)
      : outside.active
        ? outside.open.floorAt(player.x, player.z, height.y)
        : (findClimbSurface(this.zone.colliders, player.x, player.z, height.y, 0.34) ?? ground);
    player.floorY = height.y - floor > 0.02 || floor > ground ? floor : undefined;
    const motion = height.motion();
    if (motion) player.motion = motion;
    else if (player.motion === 'flying' || player.motion === 'gliding' || player.motion === 'jumping') player.motion = undefined;
    outside.up = outside.active ? height.y - ground : 0;
    outside.flying = height.flying;
    outside.deep = height.diving ? Math.max(0, ground - AFLOAT - height.y) : 0;
    // Still in it while climbing out, or on the way under — never inside dry dug pits or underground tunnels.
    const inDugPit = Boolean(this.game.world.flags.terrainDeltas && outside.open.isUnderground(player.x, player.z, height.y));
    player.water = outside.active && height.y < ground - 0.04 && !inDugPit ? ground : undefined;
    this.stepped = { zone: this.zone.zoneId, x: player.x, z: player.z };
  }

  /** Being put somewhere by a door, a view or the game starts on the ground there. */
  private settleHeight(): void {
    if (this.weightless) return;
    const { stepped, player, outside } = this;
    const same = stepped.zone === this.zone.zoneId || (stepped.zone.startsWith('outside:') && outside.active);
    if (same && Math.hypot(stepped.x - player.x, stepped.z - player.z) < 0.5) return;
    if (outside.active) {
      const elevated = outside.open.floorAt(player.x, player.z, player.y);
      if (Math.abs(elevated - player.y) < 0.6) {
        this.height.place(elevated);
        this.showHeight();
        return;
      }
    }
    this.height.place(this.restAt(player.x, player.z));
  }

  /** Active underground excavation state at the player's current position, or null on the surface. */
  getUndergroundState(): { layer: number; depthM: number; shored: boolean; ceilingY: number | null } | null {
    if (!this.outside.active) return null;
    return this.outside.open.isUnderground(this.player.x, this.player.z, this.player.y);
  }

  /** Where the feet are standing still there: on the ground or a stair, or under water. */
  private restAt(x: number, z: number): number {
    return this.groundAt(x, z) - (this.outside.active ? this.outside.open.sinkAt(x, z) : 0);
  }

  private noteInside(): void {
    const { x, z, yawRad, spotId } = this.player;
    this.outside.inside = { zoneId: this.zone.zoneId, spotId, x, z, yawRad };
  }

  setClock(minutesPerSecond: number, running: boolean): void {
    this.clock = { minutesPerSecond: minutesPerSecond > 0 ? minutesPerSecond : 0.2, running: running && minutesPerSecond > 0 };
  }

  /** Remember effort and distance for the game to charge. */
  private travelled(mode: string, seconds: number, metres: number): void {
    const min = seconds * this.clock.minutesPerSecond;
    const leg = (this.outside.legs[mode] ??= { min: 0, m: 0 });
    leg.min += min;
    leg.m += metres;
    if (!this.clock.running) this.outside.owed += min;
  }

  /** The journey so far by one mode, saved and unsaved. */
  legSoFar(mode: string): StreetLeg {
    const saved = worldPositionOf(this.game.world)?.legs?.[mode];
    const now = this.outside.legs[mode];
    return { min: (saved?.min ?? 0) + (now?.min ?? 0), m: (saved?.m ?? 0) + (now?.m ?? 0) };
  }

  /** Out of their depth, head above water. */
  get swimming(): boolean {
    return this.outside.active && !this.outside.ride && !this.height.aloft && this.afloatAt(this.player.x, this.player.z);
  }
  private afloatAt(x: number, z: number): boolean {
    return this.outside.open.sinkAt(x, z) >= AFLOAT - 0.06 && this.height.y < this.groundAt(x, z) - 0.9;
  }
  /** Under the water. */
  get diving(): boolean {
    return this.outside.active && this.height.diving;
  }
  /** How far under, in metres, and how much of a breath is left; null for whoever needs none. */
  get under(): { metres: number; breath: number | null } | null {
    const { deep, breath } = this.outside;
    if (!this.diving && !(this.outside.active && breath < 1 && this.swimming)) return null;
    return { metres: deep, breath: this.swim.dive.breath ? null : breath };
  }
  /** What the player gets about by out here. */
  private byNow(): GoingBy {
    if (this.height.diving) return 'dive';
    if (this.height.flying) return 'air';
    const { can } = this.swim;
    // Whoever is in deep already has to get out of it somehow.
    return can.reason && this.outside.open.depthAt(this.player.x, this.player.z) <= WADE ? 'wade' : 'swim';
  }
  /** Down, if they can. */
  private goUnder(): void {
    const { swim, height, player } = this;
    if (swim.dive.reason) {
      if (!swim.hushed) height.notice = swim.dive.reason;
      swim.hushed = 4;
    } else if (this.outside.open.depthAt(player.x, player.z) > AFLOAT + 0.35) {
      height.dive();
      this.fx.add('ripple', { x: player.x, y: 0.04, z: player.z }, undefined, undefined, 1.4);
    }
  }
  /** Getting tired in the water, and what happens when nothing is left. */
  private stepSwim(dt: number, distance: number, toward: { x: number; z: number }): void {
    const { swim, player } = this;
    const { open } = this.outside;
    if ((swim.age += dt) > 1) {
      swim.age = 0;
      swim.can = swimOf(this.game, player.id);
      this.height.swims = !swim.can.reason;
      swim.dive = diveOf(this.game, player.id);
    }
    this.breathe(dt);
    if (this.washedUp) return;
    swim.hushed = Math.max(0, swim.hushed - dt);
    const go = Math.hypot(toward.x, toward.z);
    if (swim.can.reason && go > 0.1 && !swim.hushed && !this.height.aloft && open.depthAt(player.x, player.z) > WADE * 0.7) {
      const [x, z] = [player.x + (toward.x / go) * 0.6, player.z + (toward.z / go) * 0.6];
      if (open.depthAt(x, z) > WADE) {
        this.height.notice = swim.can.reason;
        swim.hushed = 4;
      }
    }
    if (!this.swimming) {
      swim.warned &&= this.legSoFar('swim').min > 0;
      return;
    }
    this.travelled(this.height.diving ? 'dive' : 'swim', dt, distance);
    if (swim.age) return;
    const left =
      this.game.stat(player.id, 'need.energy') - (swimEffort(this.game, player.id) * (this.legSoFar('swim').min + this.legSoFar('dive').min)) / 60;
    if (left < 9 && !swim.warned) {
      swim.warned = true;
      this.height.notice = 'Your arms are getting heavy. Make for the shore.';
    }
    if (left < 0.5) this.washAshore();
  }

  /** Using up a breath under the water, and getting it back above. */
  private breathe(dt: number): void {
    const { swim, outside, height } = this;
    if (!height.diving || swim.dive.breath) {
      outside.breath = Math.min(1, outside.breath + dt / 3.5);
      if (outside.breath > 0.5) swim.gasping = false;
      return;
    }
    outside.breath = Math.max(0, outside.breath - (dt * ((this.player.speedMps ?? 0) > 1.6 ? 1.35 : 1)) / swim.dive.seconds);
    if (outside.breath < 0.3 && !swim.gasping) {
      swim.gasping = true;
      height.notice = 'Your chest is tight. You need air.';
    }
    if (outside.breath <= 0) this.washAshore();
  }

  private washAshore(): void {
    this.comeAshore();
    this.washedUp = true;
  }
  /** Out of the water, on the nearest dry land. */
  comeAshore(): void {
    const { player } = this;
    const { open } = this.outside;
    Object.assign(player, open.shoreFrom(player.x, player.z), { vx: 0, vz: 0, motion: undefined, pitchRad: undefined });
    this.walkWaypoints = [];
    this.height.place(this.groundAt(player.x, player.z));
    this.showHeight();
    Object.assign(this.outside, { x: player.x, z: player.z });
  }

  /** Trees on their way down: for how many seconds each. */
  private readonly coming = new Map<string, number>();
  private stages: { of: unknown; all: Map<string, string>; lost: Map<string, number> } | null = null;
  /** Boughs on their way down: of which tree, which ones, and for how long. */
  private dropping: { id: string; lost: number; t: number }[] = [];
  private falls: { step: number; list: LooseThing[]; all: LooseThing[] } | null = null;
  /** Notice a tree that was up a moment ago. */
  private watchTrees(): void {
    const now = cutTrees(this.game.world);
    if (this.stages?.of === now) return;
    const was = this.stages?.all;
    const all = new Map(Object.values(now).map((t) => [t.id, t.stage]));
    if (was) for (const t of Object.values(now)) if (justFell(t, was.get(t.id))) this.coming.set(t.id, 0);
    const lost = new Map(Object.values(now).map((t) => [t.id, t.stage === 'pruned' ? (t.lost ?? 0) : 0]));
    if (this.stages)
      for (const [id, bits] of lost) {
        const fresh = bits & ~(this.stages.lost.get(id) ?? 0);
        if (fresh) this.dropping.push({ id, lost: fresh, t: 0 });
      }
    this.stages = { of: now, all, lost };
  }
  isFalling(tree: string): boolean {
    return this.coming.has(tree);
  }
  private stepTrees(dt: number): void {
    if (this.dropping.length) this.dropping = this.dropping.map((d) => ({ ...d, t: d.t + dt })).filter((d) => d.t < BOUGH_S);
    for (const [id, t] of this.coming) {
      if (t + dt < FALL_S) this.coming.set(id, t + dt);
      else {
        this.coming.delete(id);
        this.things = null;
      }
    }
    const { open } = this.outside;
    if (open.waits && !this.coming.size && this.stages?.of === cutTrees(this.game.world)) open.waits = false;
  }

  /** Parked vehicles, dropped things, cut trees and so on around the player. */
  getLooseThings(): readonly LooseThing[] {
    const lifted = this.liftedThings();
    const held = this.outside.hands.thing();
    const list = this.outside.tumbling.showing(this.carriedAlong(this.fallingAbout()));
    return lifted.length || held ? [...list, ...lifted, ...(held ? [held] : [])] : list;
  }
  /** Out from under what was put down where they stand: the nearest free spot in the same room. */
  standClear(): void {
    const room = this.getRoomNow();
    const me = this.player;
    if (!room || me.posture !== 'stand') return;
    const r = this.playerRadius();
    const free = (x: number, z: number) => {
      if (this.outside.active) return !this.outside.open.blocked(x, z, r, room.mid.y);
      const at = this.zone.clampPosition(x, z, r);
      return Math.hypot(at.x - x, at.z - z) < 1e-4;
    };
    if (free(me.x, me.z)) return;
    const [w, d] = [room.w / 2 - r, room.d / 2 - r];
    for (let far = 0.15; far < Math.hypot(room.w, room.d); far += 0.15)
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const [x, z] = [me.x + Math.sin(a) * far, me.z + Math.cos(a) * far];
        if (Math.abs(x - room.mid.x) > w || Math.abs(z - room.mid.z) > d || !free(x, z)) continue;
        Object.assign(me, { x, z, vx: 0, vz: 0 });
        if (this.outside.active) Object.assign(this.outside, { x, z });
        return;
      }
  }
  /** What lies on furniture that is being moved about, where that is now. */
  private carriedAlong(list: readonly LooseThing[]): readonly LooseThing[] {
    const draft = draftIn(this.game.world);
    if (!draft?.piles?.size || !draft.mid) return list;
    const { mid } = draft;
    return list.map((t) => {
      const on = draft.piles!.get(t.id);
      const pose = on && poseOf(draft, on.piece);
      if (!on || !pose) return t;
      const yawRad = ((pose.turn + on.turn) * Math.PI) / 180;
      const at = lyingAt(t, fromPiece({ ...pose, x: mid.x + pose.x, z: mid.z + pose.z }, on.x, on.z), yawRad);
      // The room has been drawn without the piece meanwhile, and so without its top.
      const under = draft.arrangement.pieces.find((p) => p.key === on.piece);
      const top = under && { x: mid.x + pose.x, z: mid.z + pose.z, w: under.w, d: under.d };
      return { ...t, ...at, ...(top ? { on: top } : {}), y: on.y + (pose.up ?? 0), yawRad };
    });
  }
  private fallingAbout(): readonly LooseThing[] {
    const list = this.lyingAbout();
    if (!this.coming.size && !this.dropping.length) return list;
    const step = [...this.coming.values(), ...this.dropping.map((d) => d.t)].reduce((n, t) => n + Math.round(t * 30), 0);
    if (this.falls?.list !== list || this.falls.step !== step) {
      const cut = cutTrees(this.game.world);
      const moving = [...this.coming].flatMap(([id, t]) => (cut[id] ? cutTreeParts(this.game, this.outside.open, cut[id], t).things : []));
      const boughs = this.dropping.flatMap((d) => (cut[d.id] ? boughsFalling(this.game, this.outside.open, cut[d.id]!, d.lost, d.t) : []));
      this.falls = { step, list: list as LooseThing[], all: [...list, ...moving, ...boughs] };
    }
    return this.falls.all;
  }
  private lyingAbout(): readonly LooseThing[] {
    const { flags } = this.game.world;
    this.watchTrees();
    const mine = this.outside.active ? vehiclesOf(this.game, this.game.player.id) : null;
    const key = [
      this.zone.zoneId,
      this.zone.plan,
      flags.groundItems,
      flags.shards,
      flags.containers,
      flags.furniture,
      flags.furnitureRooms,
      mine,
      this.outside.active ? this.outside.open.houseAt(this.player.x, this.player.z, this.player.y)?.roomId : '',
      this.outside.open.version,
      this.game.player.location,
      flags.boats,
      flags.animals,
      this.outside.active ? this.game.player.flags.cart : null,
      flags.cargo,
      flags.beds,
      flags.weather,
      flags.hulls,
      flags.voyages,
      flags.driftersTaken,
      flags.timber,
      flags.timber ? Math.floor(this.game.world.time / 720) : 0,
      this.coming.size,
      this.outside.shoving.version,
      Math.floor(this.game.world.time / 30),
      heldLook(this.game),
      this.around(),
      ...this.tileNow(),
    ];
    if (!this.things || key.some((k, i) => k !== this.things!.key[i])) {
      const { open } = this.outside;
      open.parked = [];
      // Whatever drives past just now doesn't change where anything is parked.
      const { traffic, rolling } = open;
      open.traffic = open.rolling = [];
      const { shoving } = this.outside;
      shoving.clearStreet();
      const vehicles = mine
        ? [
            ...parkedVehicles(this.game, open),
            ...shoving.shoved(this.player.x, this.player.z),
            ...publicBoats(this.game, open, this.player.x, this.player.z),
          ]
            // What is on the move is drawn with what else moves.
            .filter((v) => !shoving.isMoving(v.id))
        : [];
      Object.assign(open, { traffic, rolling });
      shoving.setThings(vehicles);
      const beds = mine ? bedsAround(this.game, open, this.player.x, this.player.z) : [];
      const cut = mine ? cutTreesAround(this.game, open, this.player.x, this.player.z, new Set(this.coming.keys())) : { things: [], solid: [] };
      const adrift = this.space ? (this.around()?.things ?? []) : this.getOutThere().map((t) => t.thing);
      const modRoom = this.outside.active ? this.outside.open.houseAt(this.player.x, this.player.z, this.player.y) : null;
      const modSurfaces = modRoom ? this.modularSurfacesForRoom(modRoom) : undefined;
      this.things = {
        key,
        list: [
          ...vehicles,
          ...beds,
          ...cut.things,
          ...adrift,
          ...thingsOnGround(this.game, open, this.zone, modRoom, modSurfaces),
          ...shardsOnGround(this.game, open, this.zone, modRoom),
          ...this.hatchOutside(),
          ...heldThings(this.game, open, this.zone.plan, this.outside.active, this.player),
        ],
      };
      const boxOf = (v: LooseThing) => {
        const along = Math.abs(Math.sin(v.yawRad)) > 0.7;
        const [w, d] = along ? [v.d, v.w] : [v.w, v.d];
        const ref = mine?.some((q) => q.uid === v.id) ? { ref: v.id } : {};
        return { minX: v.x - w / 2, maxX: v.x + w / 2, minZ: v.z - d / 2, maxZ: v.z + d / 2, heightM: v.h, ...ref };
      };
      // Cars and beds are in the way; bikes lean against something.
      const wingsOf = ({ spec, x, z, yawRad }: LooseThing): WorldAABB[] => {
        if (!spec?.wings) return [];
        const { x: mx, z: mz } = onDeckToWorld({ x, z, yawRad }, { x: 0, z: spec.wings.z });
        const [w, d] = Math.abs(Math.sin(yawRad)) > 0.7 ? [spec.wings.d, spec.wings.w] : [spec.wings.w, spec.wings.d];
        return [{ minX: mx - w / 2, maxX: mx + w / 2, minZ: mz - d / 2, maxZ: mz + d / 2, heightM: 0.95 }];
      };
      const solid = vehicles.filter((v) => v.w > 1 && !v.spec?.by);
      const standing = (v: LooseThing): WorldAABB[] => {
        const ref = mine?.some((q) => q.uid === v.id) ? { ref: v.id } : {};
        return boxesFor({ x: v.x, z: v.z, yaw: v.yawRad, w: v.w, d: v.d }, v.h).map((b) => ({
          ...b,
          ...ref,
          ...(shovable(v) ? { wheels: true as const } : {}),
        }));
      };
      open.parked = [...solid.flatMap(standing), ...solid.flatMap(wingsOf), ...beds.map((b) => ({ ...boxOf(b), heightM: 0.45 })), ...cut.solid];
      open.afloat = vehicles.filter((v) => v.spec?.by === 'boat').map(boxOf);
    }
    return this.things.list;
  }

  /** What the boats lying about depend on: which way out someone is, and roughly where. */
  private tileNow(): unknown[] {
    if (!this.outside.active) return [];
    return [Math.round(this.player.x / 60), Math.round(this.player.z / 60), boatOf(this.game, this.game.player.id)];
  }

  /** Cars and traffic lights around the player; none indoors. */
  getStreetMovers(): StreetMover[] {
    if (!this.outside.active) return [];
    const riding = this.outside.ride?.guestOf;
    const transitId = this.outside.ride?.transitId;
    const seconds = typeof document !== 'undefined' && reducedMotionNow() ? 0 : performance.now() / 1000;
    const transitVehicles = this.transitStepped ? this.transitVehiclesNow : (this.transitVehiclesNow = this.getTransitVehicles(this.transitSeconds));
    // Under a roof you see your room: smoke from the house or the mill in front would drift across it.
    const roofed = !!this.outside.open.houseAt(this.player.x, this.player.z, this.player.y);
    const overhead = roofed ? [] : [chimneyMovers];
    return [
      ...streetMovers(this.game, this.outside.open, this.player.x, this.player.z),
      ...this.outside.shoving.movers(),
      ...transitMoversFromVehicles(transitVehicles.filter((v) => v.id !== transitId)),
      ...[stationMovers, ...overhead, launchMovers, hazardMovers, industryMovers, workshopMovers, waterMovers, sanitationMovers].flatMap((moving) =>
        moving(this.game.world, this.outside.open, this.player.x, this.player.z, seconds).filter((m) => !roofed || !m.parts.some((p) => p.smoke)),
      ),
      // The one we are on ourselves is drawn with us.
      ...this.othersRides
        .filter((r) => r.id !== riding)
        .map(({ id, spec, state, lookKey }): StreetMover => {
          const { x, z, yawRad } = state;
          const h = tallOf(spec);
          return {
            id: `ride:${id}`,
            model: lookKey ?? `ride:${spec.mode}`,
            x,
            y: rideHeight(state, (px, pz) => this.groundAt(px, pz)),
            z,
            yawRad,
            w: spec.w,
            d: spec.d,
            h,
            parts: spec.deck?.rotors ? deckBody(spec.deck) : rideLook(spec),
            deck: spec.deck,
            ...(spec.air ? { spin: state.spin ?? 0, bank: state.bank ?? 0 } : {}),
          };
        }),
      ...this.dronesHere(),
    ];
  }

  private dronesHere(): StreetMover[] {
    const d = this.getDrone();
    const mine = d && { id: 'mine', look: d.kind.look, x: d.x, y: d.y, z: d.z, yaw: d.yaw, loaded: !!droneOf(this.game.world)?.load };
    return [...(mine ? [mine] : []), ...this.othersDrones].map((s) => droneMover(s.id, s, this.droneSeconds));
  }

  /** What the other players here ride, as last heard. */
  private othersRides: readonly OthersRide[] = [];
  getOthersRides(): readonly OthersRide[] {
    return this.outside.active ? this.othersRides : [];
  }
  /** Where they have got to; a guest on one of them goes along. */
  setOthersRides(rides: readonly OthersRide[]): void {
    this.othersRides = rides;
    const mine = this.outside.active ? this.outside.ride : null;
    if (!mine?.guestOf) return;
    const now = rides.find((r) => r.id === mine.guestOf);
    if (now) {
      mine.state = now.state;
      this.standAboard();
      return;
    }
    // Whoever brought them here took the boat along, or is gone.
    mine.state = { ...mine.state, speed: 0 };
    if (mine.spec.air) {
      const up = aloftRide(mine.state);
      if (this.leaveAircraft(mine, true))
        this.height.notice = up ? 'Your pilot is gone. You come down safely, somewhere below.' : 'It is no longer there.';
    } else if (this.leaveBoat(mine, true)) this.height.notice = `The ${mine.spec.by ? 'boat' : mine.spec.label.toLowerCase()} is no longer there.`;
  }
  /** Step onto somebody else's deck. */
  joinRide(id: string): boolean {
    const ride = this.getOthersRides().find((r) => r.id === id);
    if (!ride?.spec.deck || !takesGuests(ride.spec.deck) || this.outside.ride) return false;
    this.outside.ride = { spec: ride.spec, state: ride.state, guestOf: id };
    this.walkWaypoints = [];
    this.player.posture = 'stand';
    this.stepOnto(this.outside.ride, ride.spec.deck);
    return true;
  }
  /** Over the side from where they stand, and about on the deck. */
  private stepOnto(ride: Riding, deck: Deck): void {
    // Too low to stand up in: straight behind the wheel of one's own, and into the nearest seat of somebody else's.
    // And straight up on the box, where the reins are, or into the cab.
    if ((deck.low || deck.team || deck.cab || deck.afoot) && !ride.guestOf) ride.aboard = null;
    else {
      const step = keepOnDeck(deck, worldToDeck(ride.state, this.player));
      ride.aboard = { ...step, yaw: deck.low ? 0 : Math.atan2(-step.x, -step.z), vx: 0, vz: 0, ...(deck.low ? { sits: true } : {}) };
    }
    this.standAboard();
  }

  /** Those there is something to do with: loose, and not in harness. */
  getHerd(): readonly AnimalSeen[] {
    return this.herdNow;
  }
  /** The animals around the player, in this room or on this street. */
  getAnimals(): readonly AnimalSeen[] {
    if (!this.outside.active) return this.herdNow;
    return [...this.herdNow, ...this.teams.list(this.pulledNow(this.getLooseThings()), (x, z) => this.groundAt(x, z))];
  }
  private readonly teams = new Teams();
  /** Everything around here with animals before it. */
  private pulledNow(things: readonly LooseThing[]): Pulled[] {
    const { open, ride } = this.outside;
    const { x, z } = this.player;
    const out = pulledInTraffic(this.game, x, z);
    for (const v of this.transitVehiclesNow) if (v.deck.team) out.push({ ...v, team: v.deck.team });
    for (const t of things) {
      // A horse of their own stands there itself (see animals-around.ts).
      const team = t.spec && !t.spec.animal && teamOf(t.spec);
      if (team) out.push({ id: t.id, x: t.x, z: t.z, yawRad: t.yawRad, speed: 0, team });
    }
    for (const r of this.othersRides) {
      const team = teamOf(r.spec);
      if (team) out.push({ ...r.state, id: `ride:${r.id}`, team });
    }
    for (const c of open.caravansNear(x, z, 130))
      if (c.team) out.push({ id: c.id, x: c.x, z: c.z, yawRad: 0, speed: 0, team: { ...CARAVAN_TEAM, coat: teamCoat('cow', c.caravanId) } });
    const mine = ride && !ride.guestOf && teamOf(ride.spec);
    if (mine) {
      const own = ride.spec.animal;
      const as = own ? { as: { id: own, name: animalsOf(this.game.world)[own]?.name ?? 'Horse', coat: this.herd.coatOf(own) ?? 'bay' } } : {};
      out.push({ ...ride.state, id: 'mine', team: mine, ...as });
    }
    return out;
  }
  private herdNow: AnimalSeen[] = [];
  /** The spot on an animal's coat under the player's hand. */
  touching: { x: number; y: number; z: number } | null = null;
  /** Something on its way across the picture. */
  animalsStir = false;

  /** Birds and squirrels; nobody's, and only out of doors. */
  getCreatures(): Creature[] {
    if (!this.outside.active) return [];
    const caught = this.angling?.caught;
    const list = this.height.diving ? this.fish.list() : this.wild.list();
    if (!caught) return list;
    const { x, z, y } = this.player;
    const yawRad = this.rodYaw(this.angling!);
    const hangs = caught.long <= 0.62;
    const [ahead, side] = [0.62, HAND];
    const at = { x: x + Math.sin(yawRad) * ahead - Math.cos(yawRad) * side, z: z + Math.cos(yawRad) * ahead + Math.sin(yawRad) * side };
    const up = hangs ? 1.42 - caught.long : (this.angling!.seated ? 0.5 : 0.12) + caught.long * 0.14;
    return [...list, { id: 'caught', ...at, up: up + y - this.groundAt(at.x, at.z), yawRad: yawRad + Math.PI / 2, shape: caught.shape }];
  }

  private wildAccumDt = 0;
  private wildTick = 0;
  private readonly trafficUsersBuf: RoadUser[] = [];

  private stepAnimals(dt: number): void {
    if (dt <= 0) return;
    const { active, open, ride } = this.outside;
    const people: { x: number; z: number; r: number }[] = [];
    this.residents.collectRoadUsers(people);
    for (const p of this.peers.values()) people.push({ x: p.x, z: p.z, r: 0.35 });
    const scene = {
      zone: this.zone,
      outside: active,
      open,
      me: this.player,
      people: [...this.residents.list(), ...this.peers.values()],
      ride: active ? ride : null,
      hitched: (id: string) => (active && !ride && this.getLooseThings().find((t) => t.spec?.animal === id)) || null,
      now: this.residents.now,
      lies: this.fallenHere(),
    };
    this.animalsStir = this.herd.step(dt, scene);
    this.herdNow = this.herd.list((x, z) => this.groundAt(x, z), scene.ride);
    // Those parked as last seen: looking again is for the view, and changes what is in the way.
    if (active && this.teams.step(dt, this.pulledNow(this.things?.list ?? []))) this.animalsStir = true;
    if (active) {
      const indoors = !ride && !!open.houseAt(this.player.x, this.player.z, this.player.y);
      this.wildAccumDt += dt;
      this.wildTick++;
      if (!indoors || (this.wildTick & 1) === 0) {
        const wDt = this.wildAccumDt;
        this.wildAccumDt = 0;
        const speed = ride ? Math.abs(ride.state.speed) : (this.player.speedMps ?? 0);
        const scary: { x: number; z: number; r?: number }[] = [...people];
        for (const a of this.herdNow) if (a.d < 1) scary.push({ x: a.x, z: a.z, r: 3 });
        for (const b of open.traffic) scary.push({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, r: 2.2 });
        this.wild.step(wDt, open, { x: this.player.x, z: this.player.z, speed }, scary, (this.residents.now / 60) % 24);
        this.fish.step(wDt, open, this.height.diving ? this.player : null);
      }
      if (this.wild.list().length || this.height.diving || this.angling) this.animalsStir = true;
    }
    this.stepTrees(dt);
    const patient = this.tending && this.herdNow.find((a) => a.id === this.tending!.id);
    if (patient && !ride) {
      // Close enough to touch, and no closer.
      const me = this.player;
      const tall = patient.h > 1;
      const touch = coatNear(patient, me.x, me.y + (tall ? 1.35 : 0.85), me.z);
      const [dx, dz] = [touch.x - me.x, touch.z - me.z];
      const gap = Math.hypot(dx, dz);
      if (gap > 0.05) {
        me.yawRad = Math.atan2(dx, dz);
        const go = Math.max(-1, Math.min(1, (gap - (tall ? 0.42 : 0.5)) * 6)) * dt * 1.3;
        const to = { x: me.x + (dx / gap) * go, z: me.z + (dz / gap) * go };
        Object.assign(me, active ? open.slide(me.x, me.z, to.x, to.z, 0.3) : this.zone.clampPosition(to.x, to.z));
      }
      this.touching = touch;
    } else this.touching = null;
    if (this.tending && (this.tending.left -= dt) <= 0) {
      this.tending = null;
      if (TENDING.has(this.player.motion ?? '')) this.player.motion = undefined;
    }
  }

  /** What is within arm's reach, so the game knows too. */
  noteBeside(ids: string[]): void {
    this.outside.beside = ids;
  }

  /** Turn to an animal and see to it; it stands still for that. */
  tendTo(id: string, seconds = 2.8): void {
    const at = this.herd.hold(id, seconds + 0.6);
    const seen = this.herdNow.find((a) => a.id === id);
    if (!at || !seen || this.outside.ride) return;
    this.walkWaypoints = [];
    this.tending = { id, left: seconds };
    Object.assign(this.player, {
      yawRad: Math.atan2(at.x - this.player.x, at.z - this.player.z),
      posture: 'stand' as const,
      locomotion: 'idle' as const,
      vx: 0,
      vz: 0,
      motion: seen.h < 1 ? 'petting-low' : 'petting',
    });
  }

  /** Turn to something on the ground and work at it. */
  workAt(x: number, z: number, motion: 'gardening' | 'watering' | 'chopping' | 'sawing' | 'chainsawing' | 'hammering', seconds = 3.2): void {
    if (this.outside.ride) return;
    this.walkWaypoints = [];
    this.tending = { id: '', left: seconds };
    Object.assign(this.player, {
      yawRad: Math.atan2(x - this.player.x, z - this.player.z),
      posture: 'stand' as const,
      locomotion: 'idle' as const,
      vx: 0,
      vz: 0,
      motion,
    });
  }

  /** Someone fishing, from the cast until what they caught has been looked at. */
  angling: Angler | null = null;
  castLine(spot: CastSpot): void {
    const { x, z } = this.player;
    this.walkWaypoints = [];
    const on = this.getDeck();
    this.angling = new Angler(spot, { x, z }, !!this.outside.ride && !on);
    if (this.outside.ride && !this.outside.ride.guestOf) this.outside.ride.state.speed = 0;
    if (on) {
      on.ride.cruise = 0;
      Object.assign(on.aboard, { yaw: Math.atan2(spot.x - x, spot.z - z) - on.ride.state.yawRad, sits: false, to: null });
      this.player.posture = 'stand';
    }
    Object.assign(this.player, {
      ...(this.outside.ride ? {} : { yawRad: Math.atan2(spot.x - x, spot.z - z), posture: 'stand' as const }),
      locomotion: 'idle' as const,
      vx: 0,
      vz: 0,
    });
  }
  /** Rod, line and float, with the height they are measured from; null when nobody is fishing. */
  getTackle(): { tackle: Tackle; ground: number } | null {
    const a = this.angling;
    if (!a || !this.outside.active) return null;
    const ground = this.player.y;
    return { tackle: a.tackle({ ...this.player, yawRad: this.rodYaw(a) }, this.groundAt(a.spot.x, a.spot.z) - ground), ground };
  }
  /** Which way the rod points. In a boat it swings round to bring the catch in over the side, where it shows. */
  private rodYaw(a: Angler): number {
    const { x, z, yawRad } = this.player;
    return a.seated ? Math.atan2(a.spot.x - x, a.spot.z - z) + (a.phase === 'shown' ? Math.min(1, a.t * 2.5) * 1.35 : 0) : yawRad;
  }
  private stepAngling(dt: number, moving: boolean): void {
    const a = this.angling;
    if (!a) return;
    a.step(dt);
    const { player: me } = this;
    if (!this.outside.active || this.swimming || moving || Math.hypot(me.x - a.from.x, me.z - a.from.z) > 0.8) a.left = true;
    else if (!a.seated) me.motion = 'fishing';
    // Side-on to the water, so that what they hold up isn't hidden behind them.
    if (a.phase === 'shown' && !this.outside.ride) me.yawRad += Math.max(0, Math.min(dt, 0.5 - a.t + dt)) * 3.4;
    if (a.left && me.motion === 'fishing') me.motion = undefined;
  }

  /** Go on with what their hands are doing, for as long as it is asked. */
  keepAtIt(): void {
    if (this.tending && this.tending.left > 0) this.tending.left = Math.max(this.tending.left, 0.4);
  }

  /** Throw a stick ahead for a dog to bring back. */
  throwStick(id: string): void {
    const { x, z, yawRad } = this.player;
    const far = this.outside.active ? 9 : 2.5;
    const to = { x: x + Math.sin(yawRad) * far, z: z + Math.cos(yawRad) * far };
    this.herd.throwFor(id, this.outside.active ? this.outside.open.nearestFree(to.x, to.z, 0.25) : this.zone.clampPosition(to.x, to.z));
  }

  /** Where an animal is standing. */
  animalSpot(id: string): { x: number; z: number; yawRad: number } | null {
    const at = this.herd.at(id);
    return at && { x: at.x, z: at.z, yawRad: at.yaw };
  }

  private trunks: { of: unknown; list: { x: number; z: number; r: number }[] } = { of: null, list: [] };
  /** Trees lying where cars would want to go. */
  private trunksAcross(): { x: number; z: number; r: number }[] {
    const cut = cutTrees(this.game.world);
    if (this.trunks.of !== cut) {
      const list = Object.values(cut).flatMap((t) => {
        if (!t.blocks || (t.stage !== 'down' && t.stage !== 'limbed')) return [];
        const way = t.way ?? 0;
        return Array.from({ length: Math.ceil(t.h * 0.75) }, (_, i) => ({
          x: t.x + Math.sin(way) * (i + 0.5),
          z: t.z + Math.cos(way) * (i + 0.5),
          r: 0.7,
        }));
      });
      this.trunks = { of: cut, list };
    }
    return this.trunks.list;
  }
  /** Active transit vehicles operating near the player. */
  private transitSeconds = 0;
  private readonly transitClocks = new Map<string, number>();
  private transitVehiclesNow: TransitVehicle[] = [];
  private transitStepped = false;
  private readonly lastBumpWearAt = new Map<string, number>();
  getTransitStops(rangeM = 120): TransitStop[] {
    return this.outside.active ? this.outside.open.transitStopsNear(this.player.x, this.player.z, rangeM) : [];
  }
  getTransitVehicles(seconds = this.transitSeconds): TransitVehicle[] {
    if (!this.outside.active) return [];
    const stops = this.outside.open.transitStopsNear(this.player.x, this.player.z, 190);
    return transitVehiclesForStops(
      stops,
      seconds,
      (x, z) => this.outside.open.groundAt(x, z),
      (id) => this.transitClocks.get(id) ?? seconds,
    );
  }
  /** Board a stopped public transit vehicle (player walks aboard as a passenger). */
  boardTransit(transitId: string): boolean {
    if (!this.outside.active || this.outside.ride) return false;
    const v = this.getTransitVehicles().find((q) => q.id === transitId);
    if (!v) return false;
    if (Math.abs(v.speed) > 0.7 && !v.stoppedAt) {
      this.height.notice = 'Wait until the vehicle stops before boarding.';
      return false;
    }
    if (!canFitInDeck(v.deck, this.playerProfile())) {
      this.height.notice = 'Too large to fit inside this cab.';
      return false;
    }
    const spec: RideSpec = {
      mode:
        v.mode === 'stagecoach'
          ? 'stagecoach'
          : v.mode === 'hover-shuttle'
            ? 'hover-shuttle'
            : v.mode === 'tram' || v.mode === 'aether-tram'
              ? 'tram'
              : 'bus',
      label: v.label,
      prop: null,
      w: v.w,
      d: v.d,
      topSpeed: 12,
      accel: 3,
      brake: 7,
      turn: 0.9,
      radius: 1.5,
      seatY: 0,
      motion: 'driving',
      deck: v.deck,
    };
    const entry = keepOnDeck(v.deck, { x: 0, z: v.deck.seats[0]?.z ?? 0 });
    this.outside.ride = {
      spec,
      state: { x: v.x, z: v.z, yawRad: v.yawRad, speed: v.speed },
      aboard: { ...entry, yaw: 0, vx: 0, vz: 0 },
      guestOf: v.id,
      transitId: v.id,
    };
    this.walkWaypoints = [];
    this.things = null;
    this.standAboard();
    return true;
  }
  private stepTransit(dt: number): void {
    if (!this.outside.active) return;
    const stepDt = Math.min(0.1, Math.max(0, dt));
    this.transitSeconds += stepDt;
    const stops = this.outside.open.transitStopsNear(this.player.x, this.player.z, 190);
    if (!stops.length) {
      if (this.transitVehiclesNow.length) this.transitVehiclesNow = [];
      this.transitStepped = true;
      return;
    }
    for (const s of stops) {
      if (!this.transitClocks.has(s.id)) this.transitClocks.set(s.id, this.transitSeconds);
    }
    const ride = this.outside.ride;
    const px = this.player.x;
    const pz = this.player.z;
    const playerRadius = ride ? Math.max(ride.spec.w, ride.spec.d) * 0.45 : 0.42;
    // Compute candidate positions once with stepped clocks; freeze only blocked stops.
    const vehicles = transitVehiclesForStops(
      stops,
      this.transitSeconds,
      (x, z) => this.outside.open.groundAt(x, z),
      (id) => (this.transitClocks.get(id) ?? this.transitSeconds) + stepDt,
    );
    const blockedStops = new Set<string>();
    if (!this.airborne) {
      for (const v of vehicles) {
        if (v.id === ride?.transitId) continue;
        const [sin, cos] = [Math.sin(v.yawRad), Math.cos(v.yawRad)];
        const dx = px - v.x;
        const dz = pz - v.z;
        const along = dx * sin + dz * cos;
        const across = Math.abs(dx * cos - dz * sin);
        const frontReach = v.d / 2 + (v.deck.team ? teamReach(v.deck.team) : 0) + 1.8 + playerRadius;
        const backReach = -(v.d / 2 + playerRadius * 0.8);
        if (across <= v.w / 2 + 0.55 + playerRadius && along >= backReach && along <= frontReach) {
          blockedStops.add(v.id.startsWith('transit:') ? v.id.slice('transit:'.length) : v.id);
        }
      }
    }
    if (blockedStops.size === 0) {
      for (const s of stops) this.transitClocks.set(s.id, (this.transitClocks.get(s.id) ?? this.transitSeconds) + stepDt);
      this.transitVehiclesNow = vehicles;
    } else {
      for (const s of stops) {
        if (!blockedStops.has(s.id)) this.transitClocks.set(s.id, (this.transitClocks.get(s.id) ?? this.transitSeconds) + stepDt);
      }
      const next = transitVehiclesForStops(
        stops,
        this.transitSeconds,
        (x, z) => this.outside.open.groundAt(x, z),
        (id) => this.transitClocks.get(id) ?? this.transitSeconds,
      );
      for (const v of next) {
        if (blockedStops.has(v.id.startsWith('transit:') ? v.id.slice('transit:'.length) : v.id)) v.speed = 0;
      }
      this.transitVehiclesNow = next;
    }
    this.transitStepped = true;
    if (!ride?.transitId) return;
    const now = this.transitVehiclesNow.find((v) => v.id === ride.transitId);
    if (now) {
      ride.state = { x: now.x, z: now.z, yawRad: now.yawRad, speed: now.speed };
      this.standAboard();
    } else {
      ride.state = { ...ride.state, speed: 0 };
    }
  }
  private processVehicleBumps(): void {
    const bumps = this.outside.shoving.consumeBumps();
    if (!bumps.length) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const who = this.game.player.id;
    const owned = vehiclesOf(this.game, who);
    const ridden = owned.find((v) => v.riding);
    for (const ev of bumps) {
      atmosphereAudio.playVehicleBump(Math.min(1, ev.closing / 10));
      const targets: string[] = [];
      if (ev.aId === 'me' && ridden) targets.push(ridden.uid);
      else if (owned.some((v) => v.uid === ev.aId)) targets.push(ev.aId);
      if (owned.some((v) => v.uid === ev.bId)) targets.push(ev.bId);
      for (const uid of targets) {
        if (nowMs - (this.lastBumpWearAt.get(uid) ?? 0) < 500) continue;
        this.lastBumpWearAt.set(uid, nowMs);
        const before = owned.find((v) => v.uid === uid);
        const prevTier = before ? wearOf(before) : 0;
        const dmg = applyCollisionWear(this.game, who, uid, ev.closing);
        if (dmg > 0) {
          const after = vehiclesOf(this.game, who).find((v) => v.uid === uid);
          if (after && after.riding && this.outside.ride && !this.outside.ride.guestOf && wearOf(after) !== prevTier) {
            const nextSpec = rideSpecOf(this.game, after);
            if (nextSpec) this.outside.ride.spec = nextSpec;
          }
          if (after && !after.riding && wearOf(after) !== prevTier) this.things = null;
        }
      }
    }
  }
  private stepTraffic(dt: number): void {
    this.stepTransit(dt);
    const { active, open, ride } = this.outside;
    if (!active) return;
    const { x, z, yawRad } = this.player;
    const users = this.trafficUsersBuf;
    users.length = 0;
    if (!this.airborne) {
      users.push(
        ride ? { x, z, r: ride.spec.w / 2, d: ride.spec.d, yaw: ride.state.yawRad, speed: ride.state.speed } : { x, z, r: 0.35, yaw: yawRad },
      );
    }
    this.residents.collectRoadUsers(users);
    for (const a of this.herdNow) users.push({ x: a.x, z: a.z, r: a.w / 2 });
    for (const b of this.teams.bodies()) users.push({ x: b.x, z: b.z, r: 0.4 });
    const trunks = this.trunksAcross();
    for (let i = 0; i < trunks.length; i++) users.push(trunks[i]!);
    const traffic = trafficOf(this.game.world);
    const { shoving } = this.outside;
    if (!ride && shoving.tow) shoving.leave();
    if (shoving.hold && (ride || this.airborne)) shoving.letGo();
    // Reconnect a persisted tow hitch after reload once loose things are available.
    if (ride && !ride.aboard && !ride.guestOf && !shoving.tow && shoving.syncSavedHitch()) {
      shoving.resume(ride.spec, ride.state);
    }
    shoving.roadUsers(users);
    traffic.step(dt, { x, z }, users, (this.game.world.time / 60) % 24, shoving.hasRoom);
    const boxes = carBoxes(traffic, x, z);
    for (const v of this.transitVehiclesNow) {
      if (v.id === ride?.transitId || Math.hypot(v.x - x, v.z - z) >= 20) continue;
      const extra = v.deck.team ? teamReach(v.deck.team) : 0;
      const [sin, cos] = [Math.sin(v.yawRad), Math.cos(v.yawRad)];
      const shift = extra / 2;
      boxes.push(...boxesFor({ x: v.x + sin * shift, z: v.z + cos * shift, yaw: v.yawRad, w: v.w * 0.92, d: v.d + extra }, 2.6));
    }
    open.traffic = boxes;
    shoving.step(dt, ride || this.airborne ? null : { x, z });
    this.processVehicleBumps();
    if (shoving.stale) this.lyingAbout();
  }

  get isOutside(): boolean {
    return this.outside.active;
  }

  getOpenWorld(): OpenWorld {
    return this.outside.open;
  }

  getRide(): Riding | null {
    return this.outside.active ? this.outside.ride : null;
  }
  /** The same, while they are the one steering it. */
  getHelm(): Riding | null {
    const ride = this.getRide();
    return ride && !ride.aboard ? ride : null;
  }
  /** The deck they are about on. */
  getDeck(): { deck: Deck; ride: Riding; aboard: Aboard } | null {
    const ride = this.getRide();
    return ride?.aboard && ride.spec.deck ? { deck: ride.spec.deck, ride, aboard: ride.aboard } : null;
  }

  /** The nearest venue whose entrance is within reach. */
  getDoorInReach(): OutdoorDoor | null {
    if (!this.outside.active || this.airborne) return null;
    const reach = this.outside.ride ? 5 : 2;
    return (
      this.outside.open
        .doorsNear(this.player.x, this.player.z, 12)
        // Out in the open there is a way past above and below it as well.
        .find((d) => !d.openAir && Math.hypot(d.x - this.player.x, d.z - this.player.z, this.weightless ? this.height.y : 0) <= reach) ?? null
    );
  }

  /** The open-air venue whose ground the player is standing on. */
  getOpenAirHere(): OutdoorDoor | null {
    if (!this.outside.active) return null;
    const { x, z } = this.player;
    const on = (a: OutdoorDoor['area']) => !!a && x > a.minX && x < a.maxX && z > a.minZ && z < a.maxZ;
    return this.outside.open.doorsNear(x, z, 30).find((d) => on(d.area)) ?? null;
  }

  /** Go straight to a spot, for views where you choose instead of walking. The way there still counts. */
  goTo(x: number, z: number): void {
    this.acting = null;
    const at = this.outside.active ? this.outside.open.nearestFree(x, z, 0.34) : this.zone.clampPosition(x, z);
    if (this.outside.active) {
      const m = Math.hypot(at.x - this.player.x, at.z - this.player.z);
      this.travelled('walk', m / 2.4, m);
      Object.assign(this.outside, at);
    }
    this.walkWaypoints = [];
    Object.assign(this.player, at);
    if (!this.outside.active) this.noteInside();
  }

  private actAdjustKey = '';

  /** Keep up with what the player is busy with; null when they're free. */
  setAct(place: ActPlace | null, opts?: ActPerchOptions): void {
    const key = opts
      ? `${opts.target?.x.toFixed(2) ?? ''},${opts.target?.z.toFixed(2) ?? ''}:${opts.slotIndex ?? ''}:${opts.nudge?.x.toFixed(2) ?? ''},${opts.nudge?.z.toFixed(2) ?? ''},${opts.nudge?.yawRad.toFixed(2) ?? ''}`
      : '';
    if (place === this.actPlace && key === this.actAdjustKey) return;
    const samePlace = place === this.actPlace && this.acting !== null;
    this.actPlace = place;
    this.actAdjustKey = key;
    if (place) this.startAct(place, opts, samePlace);
    else this.endAct();
  }

  /** Walk over to where something hands-on is done, going to the room that has what it needs. */
  private startAct(place: ActPlace, opts?: ActPerchOptions, snapOnly = false): void {
    if (this.outside.active && this.outside.ride) this.dismount();
    const here = this.game.world.places[this.game.player.location];
    if (this.outside.active) {
      let bAt = this.outside.open.buildingAt(this.player.x, this.player.z, this.player.y);
      if (bAt && here && bAt.room.placeId === here.id && bAt.obj?.lod?.interiorBuilder) {
        let props = bAt.obj.lod.interiorBuilder().workProps.filter((p) => p.roomId === bAt!.room.roomId);
        const has = (list: readonly PlacedProp[]) => list.some((p) => servesAs(p, place.kinds));
        if (!has(props)) {
          const targetRoom = roomForAct(place, roomsOfPlace(here), bAt.room.roomId);
          if (targetRoom && targetRoom.id !== bAt.room.roomId) {
            this.walkIntoBuildingRoom(here.id, targetRoom.id);
            bAt = this.outside.open.buildingAt(this.player.x, this.player.z, this.player.y);
            if (bAt?.obj?.lod?.interiorBuilder) {
              props = bAt.obj.lod.interiorBuilder().workProps.filter((p) => p.roomId === bAt!.room.roomId);
            }
          }
        }
        const rm = bAt?.room;
        const clampRoom = (x: number, z: number) =>
          rm
            ? this.outside.open.nearestFree(
                clamp(x, rm.minX + 0.35, rm.maxX - 0.35),
                clamp(z, rm.minZ + 0.35, rm.maxZ - 0.35),
                0.3,
                'foot',
                this.player.y,
              )
            : this.zone.clampPosition(x, z);
        const others = this.residents.list().filter((o) => o.locomotion === 'idle');
        const perch = actPerch(place, this.player, props, others, clampRoom, false, opts);
        if (snapOnly) {
          this.acting = { perch, motion: place.motion, wait: 0 };
        } else {
          this.setWalkTarget(perch.x, perch.z);
          this.acting = { perch, motion: place.motion, wait: 2.5 };
        }
        this.player.motion = snapOnly ? place.motion : undefined;
        return;
      }
    }
    if (!this.outside.active) {
      const has = (z: InteriorZone) => !!z.plan?.props.some((p) => servesAs(p, place.kinds));
      const room = here && !has(this.zone) ? roomForAct(place, roomsOfPlace(here), this.zone.room.id) : null;
      if (room && room.id !== this.zone.room.id) this.enterRoomById(room.id);
    }
    const others = this.residents.list().filter((o) => o.locomotion === 'idle');
    const perch = actPerch(
      place,
      this.player,
      this.zone.plan?.props ?? [],
      others,
      (x, z) => this.zone.clampPosition(x, z),
      this.outside.active,
      opts,
    );
    if (snapOnly) {
      this.acting = { perch, motion: place.motion, wait: 0 };
    } else {
      this.setWalkTarget(perch.x, perch.z);
      this.acting = { perch, motion: place.motion, wait: 2.5 };
    }
    this.player.motion = snapOnly ? place.motion : undefined;
  }

  /** Where the player is doing something hands-on, once they've got there. */
  getActPerch(): Perch | null {
    return this.acting && this.acting.wait <= 0 ? this.acting.perch : null;
  }

  /** True while the player is still walking toward a hands-on station (before arriving). */
  isApproachingAct(): boolean {
    return Boolean(this.acting && this.acting.wait > 0);
  }

  private endAct(): void {
    if (!this.acting) return;
    const { perch } = this.acting;
    this.acting = null;
    this.player.motion = undefined;
    // Up off the seat or the treadmill, staying inside the open-world room bounds when outside.active is true.
    if (this.outside.active) {
      const bAt =
        this.outside.open.buildingAt(perch.x, perch.z, this.player.y) ?? this.outside.open.buildingAt(this.player.x, this.player.z, this.player.y);
      const rm = bAt?.room;
      const landed = rm
        ? this.outside.open.nearestFree(
            clamp(perch.x, rm.minX + 0.35, rm.maxX - 0.35),
            clamp(perch.z, rm.minZ + 0.35, rm.maxZ - 0.35),
            0.3,
            'foot',
            this.player.y,
          )
        : this.outside.open.nearestFree(perch.x, perch.z, 0.3, 'foot', this.player.y);
      Object.assign(this.player, { x: landed.x, z: landed.z, posture: 'stand' as const });
      Object.assign(this.outside, { x: this.player.x, z: this.player.z });
      this.height.place(this.outside.open.floorAt(this.player.x, this.player.z, this.player.y));
      this.showHeight();
    } else {
      Object.assign(this.player, this.zone.clampPosition(perch.x, perch.z), { posture: 'stand' as const });
      this.noteInside();
    }
  }

  /** On the way there, then settled. True once settled, when nothing else moves the player. */
  private stepAct(dt: number): boolean {
    const act = this.acting;
    if (!act) return false;
    if (act.wait > 0) {
      act.wait -= dt;
      const dist = Math.hypot(act.perch.x - this.player.x, act.perch.z - this.player.z);
      const isSolidStepIn = (act.perch.posture === 'lie' || act.motion === 'reaching') && dist <= 1.35;
      if (!isSolidStepIn && this.walkWaypoints.length && act.wait > 0) return false;
      act.wait = 0;
      this.walkWaypoints = [];
      Object.assign(this.player, { motion: act.motion, posture: act.perch.posture, locomotion: 'idle', vx: 0, vz: 0 });
    }
    const k = Math.min(1, dt * 10);
    this.player.x += (act.perch.x - this.player.x) * k;
    this.player.z += (act.perch.z - this.player.z) * k;
    this.player.yawRad = stepShortestAngleYaw(this.player.yawRad, act.perch.yaw, dt * 9).yawRad;
    Object.assign(this.player, { speedMps: 0, forwardSpeedMps: 0, strafeSpeedMps: 0, angularVelRadPerSec: 0, distanceDeltaM: 0 });
    return true;
  }

  /** Sit on a bench or anything else out here. */
  sitAt(x: number, z: number, yawRad = 0): void {
    this.walkWaypoints = [];
    const on = this.getDeck();
    if (on) {
      const seat = [...on.deck.seats].sort(
        (a, b) => Math.hypot(a.x - on.aboard.x, a.z - on.aboard.z) - Math.hypot(b.x - on.aboard.x, b.z - on.aboard.z),
      )[0];
      if (!seat) return;
      Object.assign(on.aboard, seat, { vx: 0, vz: 0, sits: true, to: null });
      Object.assign(this.player, { posture: 'sit' as const, locomotion: 'idle' as const });
      this.standAboard();
      return;
    }
    Object.assign(this.player, { x, z, yawRad, vx: 0, vz: 0, posture: 'sit' as const, locomotion: 'idle' as const });
  }

  /** The ladder in this room to a hatch in the roof; or, up on that roof, the hatch back in. */
  getHatch(): { x: number; z: number; room: RoomDef } | null {
    const place = this.game.world.places[this.game.player.location];
    const room = place && roomsOfPlace(place).find((r) => r.tags?.includes('roof'));
    if (!room) return null;
    if (this.outside.active) {
      if (this.outside.up < 2.5 || this.weightless) return null;
      const roof = this.roof(place.id);
      return roof && Math.abs(roof.up - this.outside.up) < 0.5 ? { x: roof.x, z: roof.z, room } : null;
    }
    const ladder = this.zone.room.id === room.id && this.zone.plan?.props.find((p) => p.kind === 'ladder');
    return ladder && this.roof(place.id) ? { x: ladder.x, z: ladder.z, room } : null;
  }

  private hatchOutside(): LooseThing[] {
    const place = this.outside.active ? this.game.world.places[this.game.player.location] : null;
    const at = place && !this.weightless && roomsOfPlace(place).some((r) => r.tags?.includes('roof')) && this.roof(place.id);
    return at ? [roofHatch({ x: at.x, y: this.outside.open.groundAt(at.x, at.z) + at.up, z: at.z })] : [];
  }

  private roofAt: { key: string; at: ReturnType<OpenWorld['roofOf']> } | null = null;
  private roof(placeId: string): ReturnType<OpenWorld['roofOf']> {
    const key = `${placeId}:${this.outside.open.version}`;
    if (this.roofAt?.key !== key) this.roofAt = { key, at: this.outside.open.roofOf(placeId) };
    return this.roofAt.at;
  }

  /** Up the ladder onto the roof, or down through the hatch. */
  useHatch(): boolean {
    const hatch = this.getHatch();
    if (!hatch) return false;
    if (this.outside.active) {
      this.goInside(hatch.room.id);
      const ladder = this.getHatch();
      if (ladder) Object.assign(this.player, this.zone.clampPosition(ladder.x, ladder.z + 0.8), { posture: 'stand' as const, yawRad: 0 });
      this.height.place(this.groundAt(this.player.x, this.player.z));
      this.showHeight();
      this.noteInside();
      return true;
    }
    const { x, z: middle, up } = this.roof(this.game.player.location)!;
    const { open } = this.outside;
    // Beside the hatch, where there is roof to stand on.
    const y = open.groundAt(x, middle) + up;
    const z =
      [0.85, -0.85].map((d) => middle + d).find((at) => Math.abs(open.floorAt(x, at, y) - y) < 0.1 && !open.blocked(x, at, 0.34, y)) ?? middle;
    Object.assign(this.outside, { active: true, placeId: this.game.player.location, x, z, yawRad: 0, ride: null, up, flying: false });
    this.syncFromGame(true);
    this.height.place(y);
    this.showHeight();
    return true;
  }

  /** Go out of the front door onto the street. False when the place isn't on the map. */
  stepOutside(): boolean {
    const placeId = this.game.player.location;
    if (whyNoWayOut(this.game, this.game.player.id, placeId)) return false;
    const sewerDist = sewerDistrict(placeId);
    if (sewerDist) {
      const m = this.outside.open.manholeForRoom(sewerDist, this.zone.room.id);
      const fallback = this.outside.open.doorOf(placeId);
      const spot = m ?? fallback;
      if (spot) {
        const at = this.outside.open.nearestFree(spot.x, spot.z + 0.5, 0.34);
        Object.assign(this.outside, { active: true, placeId, x: at.x, z: at.z, yawRad: 0, ride: null, up: 0, flying: false });
        this.syncFromGame(true);
        this.height.place(this.outside.open.groundAt(at.x, at.z));
        this.showHeight();
        return true;
      }
    }
    const door = this.outside.open.doorOf(placeId);
    if (!door) return false;
    const lock = overNothing(this.game.world, placeId) && lockOf(this.outside.open, placeId);
    if (lock) {
      // A step out of the lock, with a hand still on the rail and the line made fast.
      const out = { active: true, placeId, x: lock.x, z: lock.z + lock.way * 0.5, yawRad: lock.way > 0 ? 0 : Math.PI, up: lock.y, line: true };
      Object.assign(this.outside, out, { ride: null, flying: false, deep: 0, breath: 1 });
      this.syncFromGame(true);
      this.setAdrift(lock.y);
      return true;
    }
    const inBldg = this.outside.active ? this.outside.open.houseAt(this.player.x, this.player.z, this.player.y) : null;
    const bldg = inBldg && !door.openAir ? this.outside.open.buildingOf(placeId) : null;
    const sign = bldg?.blueprint?.front === 'north' ? -1 : 1;
    const outZ = bldg ? bldg.z + sign * (bldg.d / 2 + 1.5) : door.z + 0.5;
    const at = this.outside.open.nearestFree(bldg ? bldg.x : door.x, outZ, 0.34);
    Object.assign(this.outside, { active: true, placeId, x: at.x, z: at.z, yawRad: sign > 0 ? 0 : Math.PI, ride: null, up: 0, flying: false });
    this.syncFromGame(true);
    this.height.place(this.outside.open.groundAt(at.x, at.z));
    this.showHeight();
    return true;
  }

  /** Place the player directly inside a walkable open-world modular building's room without teleporting out of the world. */
  walkIntoBuildingRoom(placeId: string, roomId?: string): boolean {
    const b = this.outside.open.buildingOf(placeId);
    if (!b || b.solid || !b.lod?.interiorBuilder) return false;
    const door = b.blueprint?.doors[0];
    if (door) {
      const clearance = doorClearanceFor({ w: door.w, h: door.h }, this.playerProfile());
      if (clearance === 'blocked') {
        this.height.notice = 'This doorway is too small to pass through.';
        return false;
      }
      this.player.ducking = clearance === 'duck';
    }
    const rooms = b.lod.interiorBuilder().rooms;
    if (!rooms.length) return false;
    const place = this.game.world.places[placeId];
    const targetDef = roomId && place ? roomsOfPlace(place).find((r) => r.id === roomId) : undefined;
    const rm =
      (roomId ? rooms.find((r) => r.roomId === roomId) : undefined) ??
      (targetDef ? rooms.find((r) => r.kind === targetDef.kind || r.roomName.toLowerCase() === targetDef.name.toLowerCase()) : undefined) ??
      rooms.find((r) => r.level === 0) ??
      rooms[0]!;
    const cx = (rm.minX + rm.maxX) / 2;
    const cz = (rm.minZ + rm.maxZ) / 2;
    const spot = this.outside.open.nearestFree(cx, cz, this.playerRadius(), 'foot', rm.floorY);
    if (this.game.player.location !== placeId && place) {
      this.game.emit('move', { who: this.game.player.id, to: placeId });
    }
    if (roomId && place) {
      enterRoom(this.game, placeId, roomId);
    }
    Object.assign(this.outside, {
      active: true,
      placeId,
      x: spot.x,
      z: spot.z,
      yawRad: 0,
      ride: null,
      up: rm.floorY - this.outside.open.groundAt(spot.x, spot.z),
      flying: false,
    });
    this.portalCooldownSec = 0.6;
    this.syncFromGame(true);
    this.height.place(this.outside.open.groundAt(spot.x, spot.z) + this.outside.up);
    this.showHeight();
    return true;
  }

  /** Back through the door of the place the game says we're at. */
  goInside(roomId?: string): boolean {
    const place = this.game.world.places[this.game.player.location];
    if (!place || !roomsOfPlace(place).length) return false;
    // The door leads to the room behind it, whichever one you were in before.
    const room = roomId ?? floorplanOfPlace(place)?.entrance.roomId;
    if (room && currentRoomOf(this.game, place.id)?.id !== room) enterRoom(this.game, place.id, room);
    this.outside.active = false;
    this.outside.shoving.settle();
    this.outside.placeId = place.id;
    this.outside.ride = null;
    this.portalCooldownSec = 1;
    this.syncFromGame(true);
    // Just inside the door you came through.
    const door = this.zone.portals.find((p) => p.kind === 'exit');
    if (door) {
      const pull = 1.15 / Math.max(1.15, Math.hypot(door.x, door.z));
      Object.assign(this.player, this.zone.clampPosition(door.x * (1 - pull), door.z * (1 - pull)), { posture: 'stand' as const });
      this.noteInside();
    }
    this.height.place(this.groundAt(this.player.x, this.player.z));
    this.showHeight();
    return true;
  }

  /** Get on. `from` is where the vehicle stands; without it, it's one you had with you. */
  mount(spec: RideSpec, from?: { x: number; z: number; yawRad: number }): boolean {
    if (!this.outside.active || this.height.aloft) return false;
    if (spec.deck && !canFitInDeck(spec.deck, this.playerProfile())) {
      this.height.notice = 'Too large to fit inside this cab.';
      return false;
    }
    // It isn't in its own way.
    if (from) {
      this.outside.open.parked = this.outside.open.afloat = [];
      this.outside.shoving.setThings([]);
    }
    this.things = null;
    const start = from ?? this.player;
    const at = this.outside.open.nearestFree(start.x, start.z, spec.by ? spec.radius : spec.radius + 0.1, spec.by);
    const state = { x: at.x, z: at.z, yawRad: start.yawRad, speed: 0 };
    this.outside.ride = { spec, state };
    this.outside.shoving.resume(spec, state);
    this.walkWaypoints = [];
    this.player.posture = 'stand';
    if (spec.deck) {
      this.stepOnto(this.outside.ride, spec.deck);
      Object.assign(this.outside, { x: state.x, z: state.z });
      return true;
    }
    Object.assign(this.player, at);
    return true;
  }

  /** Put the player where they are on the deck, wherever that has got to. */
  private standAboard(): void {
    const ride = this.outside.ride;
    const deck = ride?.spec.deck;
    if (!ride || !deck) return;
    const { state, aboard } = ride;
    const at = onDeckToWorld(state, aboard ?? deck.helm);
    const y = rideHeight(state, (x, z) => this.groundAt(x, z)) + deck.y + (aboard ? 0 : (deck.helmUp ?? 0));
    Object.assign(this.player, at, { y, floorY: y, yawRad: state.yawRad + (aboard?.yaw ?? 0), water: undefined });
    if (deck.low || (!aboard && deck.helmSits)) this.player.posture = 'sit';
  }
  /** Take the wheel. */
  takeHelm(): void {
    const ride = this.outside.ride;
    if (ride?.transitId) {
      this.height.notice = `The operator is driving this ${ride.spec.label}.`;
      return;
    }
    if (!ride?.aboard || ride.guestOf) return;
    ride.aboard = null;
    ride.cruise = 0;
    Object.assign(this.player, { posture: 'stand' as const, vx: 0, vz: 0, locomotion: 'idle' as const });
    this.standAboard();
  }
  /** Let go of it. Under way, she holds her course. */
  leaveHelm(): void {
    const ride = this.outside.ride;
    if (!ride?.spec.deck || ride.aboard) return;
    const { air, deck } = ride.spec;
    if (deck.low || deck.cab) {
      const seat = deck.low && nearestSeat(deck, deck.helm);
      if (Math.abs(ride.state.speed) > 0.7) this.height.notice = 'Not while it is moving. Stop first.';
      else if (deck.cab) {
        // Out of the cab and up onto the boards behind it.
        Object.assign(ride, { cruise: 0, aboard: { ...keepOnDeck(deck, deck.helm), yaw: Math.PI, vx: 0, vz: 0 } });
        this.player.posture = 'stand';
        this.player.motion = undefined;
        this.standAboard();
      } else if (seat) {
        Object.assign(ride, { cruise: 0, aboard: { ...seat, vx: 0, vz: 0, sits: true } });
        this.player.motion = undefined;
        this.standAboard();
      }
      return;
    }
    ride.cruise =
      air && !aloftRide(ride.state)
        ? 0
        : air?.kind === 'plane' || Math.hypot(ride.state.speed, this.space ? (ride.state.slide ?? 0) : 0) > 0.8
          ? 1
          : 0;
    this.player.posture = 'stand';
    ride.aboard = { ...ride.spec.deck.helm, yaw: 0, vx: 0, vz: 0 };
    this.player.motion = undefined;
    this.standAboard();
  }
  /** Sail on, or lie still, from anywhere on deck. */
  setCruise(on: boolean): void {
    const ride = this.outside.ride;
    if (!ride?.aboard || ride.guestOf) return;
    if (on && ride.spec.air && !aloftRide(ride.state)) this.height.notice = 'Somebody has to take her up first.';
    else if (on && !ride.spec.air && this.shoalAhead(ride, 3)) this.height.notice = "There isn't room to sail on from here. Take the wheel.";
    else ride.cruise = on ? 1 : 0;
  }
  get cruising(): boolean {
    return !!this.outside.ride?.cruise;
  }
  /** In the air, in something they fly or are flown in. */
  get airborne(): boolean {
    const ride = this.getRide();
    return !!ride && aloftRide(ride.state);
  }
  /** One step of an aircraft, saying whatever the pilot should hear. */
  private stepAircraft(ride: Riding, stick: Stick, dt: number): RideState {
    const { open } = this.outside;
    const { spec, state: from } = ride;
    const around = this.around();
    if (around) return this.stepOutThere(ride, around, stick, dt);
    const wide = Math.max(spec.radius, (spec.wings?.w ?? 0) * 0.28);
    const sky: Sky = {
      // Nobody gets to the next world by flying over the edge of this one.
      move: (x, z, feet) =>
        farOut(this.game.world, Math.floor(x / CHUNK_METRES))
          ? from
          : open.slide(from.x, from.z, x, z, spec.radius, feet, feet === undefined ? undefined : 'craft'),
      ground: (x, z) => open.groundAt(x, z),
      top: (x, z) => open.topOver(x, z, wide),
      bars: (x, z, yaw) => open.noLanding(x, z, yaw, spec.radius, spec.d),
    };
    const { state, notice } = stepFlight(from, spec, stick, dt, sky);
    if (!notice) this.barred = null;
    else if (notice !== this.barred) this.height.notice = this.barred = notice;
    return state;
  }
  /** One step where there is no air. On a course the numbers do it. */
  private stepOutThere(ride: Riding, around: SpaceAround, stick: Stick, dt: number): RideState {
    const under = this.space?.until !== undefined;
    const asked = Math.abs(stick.throttle) + Math.abs(stick.steer) + Math.abs(stick.rise) > 0.1;
    const { state, notice, bump = 0 } = stepDrift(ride.state, ride.spec, under ? { throttle: 0, steer: 0, rise: 0, hurry: false, manned: true, still: true } : stick, dt, around); // prettier-ignore
    const says = notice ?? (bump > 5 ? 'That was loud. She will want paint.' : bump > 1.5 ? 'A bump, and a long scrape.' : under && asked && stick.manned ? 'She has her course, and flies it herself.' : null); // prettier-ignore
    if (!says) this.barred = null;
    else if (says !== this.barred) this.height.notice = this.barred = says;
    return state;
  }
  /** What stands in the way of landing, as last said. */
  private barred: string | null = null;

  /** Whether something stops her within so many metres of where she would come to rest. */
  private shoalAhead({ spec, state }: Riding, spare: number): boolean {
    const far = (state.speed * state.speed) / (2 * spec.brake) + spare;
    for (let m = 1; m <= far + spec.d / 2; m += 1)
      if (this.outside.open.blocked(state.x + Math.sin(state.yawRad) * m, state.z + Math.cos(state.yawRad) * m, spec.radius, undefined, spec.by))
        return true;
    return false;
  }
  /** About on the deck, and the deck itself on its way. */
  private stepAboard(ride: Riding, aboard: Aboard, input: WorldMoveInput, dt: number): { moved: boolean; portalTriggered: null } {
    const { spec, player: me } = { spec: ride.spec, player: this.player };
    const deck = spec.deck!;
    if (ride.cruise && !spec.air && this.shoalAhead(ride, 5)) {
      ride.cruise = 0;
      this.height.notice = 'She slows down by herself: there is something ahead.';
    }
    const from = ride.state;
    const slide = (x: number, z: number) => this.outside.open.slide(from.x, from.z, x, z, spec.radius, undefined, spec.by);
    // Somebody else's goes where they take it.
    const next = ride.guestOf
      ? from
      : spec.air
        ? // A plane can't stand still: it goes round where it is instead.
          this.stepAircraft(
            ride,
            {
              throttle: !this.space && (ride.cruise || (aloftRide(from) && spec.air.kind === 'plane')) ? 1 : 0,
              steer: ride.cruise ? 0 : 0.5,
              rise: 0,
              hurry: false,
              manned: false,
              still: !ride.cruise,
            },
            dt,
          )
        : stepRide(from, spec, ride.cruise ? 0.9 : from.speed > 0.15 ? -1 : 0, 0, dt, slide, false);
    if (!ride.guestOf) {
      if (!ride.cruise && next.speed < 0.15) next.speed = 0;
      ride.state = next;
    }
    const dist = Math.hypot(next.x - from.x, next.z - from.z);

    // On foot, against the boards and not against the shore.
    const push = Math.hypot(input.moveX ?? 0, input.moveZ ?? 0);
    const [s, c] = [Math.sin(next.yawRad), Math.cos(next.yawRad)];
    let want = { x: 0, z: 0 };
    let face: number | null = null;
    this.climbWaitSec = Math.max(0, this.climbWaitSec - dt);
    if (deck.low) {
      // From seat to seat, one at a time.
      const seat = aboard.to
        ? nearestSeat(deck, aboard.to)
        : push > 0.3 && !this.climbWaitSec
          ? seatToward(deck, aboard, { x: input.moveX! * c - input.moveZ! * s, z: input.moveX! * s + input.moveZ! * c })
          : null;
      if (seat) {
        Object.assign(aboard, seat, { sits: true });
        this.climbWaitSec = 0.45;
      }
      Object.assign(aboard, { to: null, vx: 0, vz: 0 });
    } else if (push > 0.05) {
      aboard.to = null;
      const [mx, mz] = [input.moveX! / push, input.moveZ! / push];
      const pace = (input.sprint ? 3.2 : ROOM_WALK) * this.pace;
      want = { x: (mx * c - mz * s) * pace, z: (mx * s + mz * c) * pace };
    } else if (aboard.to) {
      const [dx, dz] = [aboard.to.x - aboard.x, aboard.to.z - aboard.z];
      const gap = Math.hypot(dx, dz);
      if (gap < 0.1) aboard.to = null;
      else {
        const pace = Math.min(ROOM_WALK * this.pace, 0.3 + gap * 4.5);
        want = { x: (dx / gap) * pace, z: (dz / gap) * pace };
      }
    }
    const going = Math.hypot(want.x, want.z) > 0.05;
    if (going) {
      face = Math.atan2(want.x, want.z);
      if (aboard.sits) Object.assign(aboard, { sits: false });
      me.posture = 'stand';
    }
    const settle = dt > 0 ? 1 - Math.exp(-dt * (going ? 11 : 12)) : 1;
    aboard.vx += (want.x - aboard.vx) * settle;
    aboard.vz += (want.z - aboard.vz) * settle;
    const was = { x: aboard.x, z: aboard.z };
    if (Math.hypot(aboard.vx, aboard.vz) > 0.02) Object.assign(aboard, walkDeck(deck, was, { x: was.x + aboard.vx * dt, z: was.z + aboard.vz * dt }));
    const walked = Math.hypot(aboard.x - was.x, aboard.z - was.z);
    // Nothing for it but to stop, where a railing is in the way.
    if (aboard.to && walked < 0.1 * dt) aboard.to = null;
    if (input.strafeMode && input.facingYawRad !== undefined && !aboard.sits) face = input.facingYawRad - next.yawRad;
    const turned = face === null ? 0 : stepShortestAngleYaw(aboard.yaw, face, 9.5 * dt).deltaRad;
    aboard.yaw += turned;
    const speed = dt > 1e-4 ? walked / dt : 0;
    const ahead = face === null ? 1 : Math.cos(Math.atan2(aboard.vx, aboard.vz) - aboard.yaw);
    Object.assign(me, {
      locomotion: speed < 0.08 ? ('idle' as const) : speed > 2.7 ? ('run' as const) : ('walk' as const),
      vx: speed ? (aboard.x - was.x) / dt : 0,
      vz: speed ? (aboard.z - was.z) / dt : 0,
      speedMps: speed,
      distanceDeltaM: walked,
      forwardSpeedMps: speed * ahead,
      strafeSpeedMps: 0,
      angularVelRadPerSec: dt > 1e-4 ? turned / dt : 0,
    });
    if (!this.angling && me.motion !== 'talking') me.motion = undefined;
    this.standAboard();
    Object.assign(this.outside, { x: next.x, z: next.z, yawRad: next.yawRad });
    if (!ride.guestOf && this.space?.until === undefined && (dist > 0.05 * dt || spec.mode.startsWith('hired'))) this.travelled(spec.mode, dt, dist);
    this.stepRipples(dt, dist);
    return { moved: dist > 1e-4 || walked > 1e-4 || turned !== 0 || next.y !== from.y || next.spin !== from.spin, portalTriggered: null };
  }

  /** Before they can climb on to the next seat. */
  private climbWaitSec = 0;

  /** Off or out of what you ride. False when there is nowhere to step to. */
  dismount(): boolean {
    const ride = this.outside.ride;
    if (!ride) return false;
    if (ride.transitId && Math.abs(ride.state.speed) > 0.7) {
      this.height.notice = 'Wait until the vehicle stops before stepping off.';
      return false;
    }
    if (ride.spec.by === 'boat') return this.leaveBoat(ride);
    if (ride.spec.air) return this.leaveAircraft(ride);
    const low = !!ride.spec.deck?.low;
    if ((low || (ride.spec.deck?.cab && !ride.guestOf)) && Math.abs(ride.state.speed) > 1.2) {
      this.height.notice = 'Not while it is moving. Stop first.';
      return false;
    }
    this.outside.ride = null;
    this.things = null;
    if (!ride.guestOf) this.outside.left = { x: round(ride.state.x), z: round(ride.state.z), yaw: round(ride.state.yawRad) };
    // Step off to the side, or out of the door next to where they sit.
    const sat = worldToDeck(ride.state, this.player);
    const door = low
      ? onDeckToWorld(ride.state, { x: (sat.x < 0 ? -1 : 1) * (ride.spec.w / 2 + 0.5), z: sat.z })
      : { x: this.player.x + Math.cos(ride.state.yawRad) * 1.3, z: this.player.z - Math.sin(ride.state.yawRad) * 1.3 };
    const at = this.outside.open.nearestFree(door.x, door.z, 0.34);
    if (ride.spec.deck) this.player.posture = 'stand';
    Object.assign(this.player, at, { y: this.groundAt(at.x, at.z), vx: 0, vz: 0, locomotion: 'idle' as const, motion: undefined, floorY: undefined });
    Object.assign(this.outside, at);
    return true;
  }

  /** Down the step behind the wing, once it stands still. */
  private leaveAircraft(ride: Riding, gone = false): boolean {
    const { open } = this.outside;
    const { state, spec } = ride;
    if (!gone && (aloftRide(state) || Math.abs(state.speed) > 0.7)) {
      this.height.notice = aloftRide(state) ? 'Not up here. Bring her down first.' : 'Not while she is rolling.';
      return false;
    }
    this.outside.ride = null;
    this.things = null;
    if (!ride.guestOf) this.outside.left = { x: round(state.x), z: round(state.z), yaw: round(state.yawRad) };
    const side = worldToDeck(state, this.player).x < 0 ? -1 : 1;
    const step = onDeckToWorld(state, { x: side * (spec.w / 2 + 0.7), z: -1.7 });
    const at = open.nearestFree(step.x, step.z, 0.34);
    Object.assign(this.player, at, { vx: 0, vz: 0, posture: 'stand' as const, locomotion: 'idle' as const, motion: undefined, floorY: undefined });
    Object.assign(this.outside, at);
    this.height.place(this.restAt(at.x, at.z));
    this.showHeight();
    return true;
  }

  /** Onto the jetty or the bank if one is near enough, or over the side for whoever can swim. */
  private leaveBoat(ride: Riding, gone = false): boolean {
    const { open } = this.outside;
    const { x, z, yawRad } = ride.state;
    if (Math.abs(ride.state.speed) > 1.2 && ride.spec.deck) {
      this.height.notice = 'Not while she is under way.';
      return false;
    }
    const from = ride.spec.deck ? this.player : ride.state;
    this.swim.can = swimOf(this.game, this.player.id);
    // Whoever can't swim isn't left out there when it goes from under them: they struggle to where they can stand, or are
    // brought back to the door they came from.
    const washed = gone && !!this.swim.can.reason;
    let near = washed ? open.nearestFree(from.x, from.z, 0.34, 'wade') : open.nearestFree(from.x, from.z, 0.34);
    const door = washed && open.blocked(near.x, near.z, 0.3, undefined, 'wade') && open.doorOf(this.outside.placeId);
    if (door) near = open.nearestFree(door.x, door.z, 0.4);
    // Far out there is no land to find, and the answer is where they are.
    const dry = washed || (Math.hypot(near.x - from.x, near.z - from.z) <= 3.2 && !open.blocked(near.x, near.z, 0.3));
    if (!dry && !gone && this.swim.can.reason) {
      this.height.notice = `Bring it in to the shore first. ${this.swim.can.reason}`;
      return false;
    }
    this.outside.ride = null;
    if (!ride.guestOf) this.outside.left = { x: round(x), z: round(z), yaw: round(yawRad) };
    this.things = null;
    // Over the nearer side, from where they stand.
    const along = ride.spec.deck ? worldToDeck(ride.state, this.player) : { x: 1, z: 0 };
    const over = onDeckToWorld(ride.state, { x: (along.x < 0 ? -1 : 1) * (ride.spec.w / 2 + 0.6), z: along.z });
    const at = dry ? near : over;
    Object.assign(this.player, at, { vx: 0, vz: 0, locomotion: 'idle' as const, motion: undefined, floorY: undefined });
    Object.assign(this.outside, at);
    this.height.place(this.restAt(at.x, at.z));
    this.showHeight();
    if (!dry) this.fx.add('splash', { x: at.x, y: 0.05, z: at.z });
    return true;
  }

  getZone(): InteriorZone {
    return this.zone;
  }

  /** Props currently placed in the room the player is inside (modular building OR classic interior). */
  getCurrentRoomProps(): readonly PlacedProp[] {
    if (this.outside.active) {
      const bAt = this.outside.open.buildingAt(this.player.x, this.player.z, this.player.y);
      if (bAt?.obj?.lod?.interiorBuilder) {
        return bAt.obj.lod.interiorBuilder().workProps.filter((p) => p.roomId === bAt.room.roomId);
      }
      return [];
    }
    return this.zone.plan?.props ?? [];
  }

  /** Current physical occupant profile for the player (kept constant across districts). */
  playerProfile(): OccupantProfile {
    return occupantProfileForCharacter(this.game, this.game.player.id);
  }

  /** Horizontal collision radius derived from the player's physical shoulder width (`0.34` exact for standard). */
  playerRadius(): number {
    return Math.max(0.24, Math.min(0.52, this.playerProfile().widthM * 0.68));
  }

  /** Physical seat height in metres at a world position (or `undefined` for legacy standard seats). */
  localSeatHeightAt(x: number, z: number, y: number, ride?: WorldActorState['rides']): number | undefined {
    if (ride?.spec.deck?.seatHeightM !== undefined) return ride.spec.deck.seatHeightM;
    if (!this.outside.active) {
      const props = this.zone.plan?.props;
      if (props?.length) {
        let bestDist = Infinity;
        let bestH: number | undefined;
        for (const p of props) {
          if (p.design) {
            const on = restHeightAt(p, x, z);
            if (on && on.off < bestDist) [bestDist, bestH] = [on.off, on.y];
            continue;
          }
          const sh = SEAT_SURFACE[p.kind];
          if (sh === undefined || p.wall) continue;
          const d = Math.hypot(x - p.x, z - p.z);
          if (d <= Math.max(p.w, p.d) * 0.65 + 0.25 && d < bestDist) {
            bestDist = d;
            bestH = sh;
          }
        }
        if (bestH !== undefined) return bestH;
      }
      return this.zone.plan?.architecture?.seatHeightM;
    }
    // In a building or a house: what one sits on says so itself, when it isn't of the usual height.
    let seat: ActivityStation | undefined;
    let least = 0.9;
    for (const s of this.zone.stations) {
      if ((s.posture !== 'sit' && s.posture !== 'lie') || (s.y !== undefined && Math.abs(s.y - y) > 1)) continue;
      const off = Math.hypot(s.x - x, s.z - z);
      if (off < least) [seat, least] = [s, off];
    }
    return seat?.seatHeightM ?? this.outside.open.architectureAt(x, z, y)?.seatHeightM;
  }

  getPlayer(): WorldActorState {
    const ride = this.getRide();
    const at = ride?.spec.deck && (ride.aboard ?? { ...ride.spec.deck.helm, yaw: 0 });
    const rides = ride ? { rides: { spec: ride.spec, ...(at ? { at: { x: at.x, z: at.z, yaw: at.yaw } } : {}) } } : {};
    const profile = this.playerProfile();
    return {
      ...this.player,
      ...rides,
      physicalHeightM: profile.heightM,
      strideScale: profile.strideScale,
      ...(this.angling?.seated ? { motion: 'fishing-afloat' } : {}),
    };
  }

  /** How high the ground is here: hills outdoors, and in a room 0 but for its stairs. */
  groundAt(x: number, z: number): number {
    return this.outside.active ? this.outside.open.groundAt(x, z) : floorIn(this.zone.flights, x, z);
  }

  getNpcsInRoom(): WorldActorState[] {
    let list = this.residents.list();
    // On the floor they are said to be on; out of doors, on the ground.
    if (this.outside.active || this.zone.flights.length) list = list.map((n) => ({ ...n, y: n.y || this.groundAt(n.x, n.z) }));
    if (this.outside.active) {
      const traffic = trafficOf(this.game.world);
      const driverActors: WorldActorState[] = [];
      for (const c of traffic.cars) {
        if (Math.hypot(c.x - this.player.x, c.z - this.player.z) > DRIVERS_SEEN) continue;
        const ch = c.driverId ? this.game.world.characters[c.driverId] : undefined;
        const [sin, cos] = [Math.sin(c.yaw), Math.cos(c.yaw)];
        // Behind the wheel of a car; and up in front on whatever else is on the roads.
        const { deck, at } = trafficDeckOf(this.game, c) ?? { deck: null, at: c };
        // What is open to look into doesn't go about by itself: a cart from elsewhere has its carter.
        if (!ch && (!deck || deck.low)) continue;
        const seat = deck?.helm ?? { x: -0.34, z: 0.25 };
        const dx = at.x + cos * seat.x + sin * seat.z;
        const dz = at.z - sin * seat.x + cos * seat.z;
        const dy = this.groundAt(at.x, at.z) + (deck ? deck.y + (deck.helmUp ?? 0) : 0.18);
        driverActors.push({
          id: ch?.id ?? `carter:${c.id}`,
          name: ch ? this.game.displayName(this.game.player.id, ch.id) : deck?.team ? 'Carter' : 'Driver',
          kind: 'npc',
          roomId: 'street',
          x: dx,
          y: dy,
          z: dz,
          floorY: dy,
          yawRad: c.yaw,
          posture: deck && !deck.helmSits && !deck.low ? 'stand' : 'sit',
          locomotion: 'idle',
          motion: deck && !deck.helmSits && !deck.low ? 'steering' : 'driving',
          wearMode: 'clothed',
          pronouns: ch?.pronouns ?? 'they',
          doing: ch ? (c.speed > 0.3 ? 'commuting by road' : 'waiting in traffic') : 'bringing goods to town',
          ...(deck?.low ? { rides: { spec: { ...RIDES.car!, deck }, at: { ...deck.helm, yaw: 0 } } } : {}),
        });
      }
      if (driverActors.length) {
        // Nobody is at the wheel and on the pavement at once.
        const driving = new Set(driverActors.map((d) => d.id));
        list = [...list.filter((n) => !driving.has(n.id)), ...driverActors];
      }
      const transitActors: WorldActorState[] = [];
      for (const v of this.transitVehiclesNow) {
        const deck = v.deck;
        const baseY = this.groundAt(v.x, v.z) + deck.y - 0.12;
        const st = { x: v.x, z: v.z, yawRad: v.yawRad };
        // Visible driver / operator seated at the helm
        const helmWorld = onDeckToWorld(st, deck.helm);
        // Up on a box the feet are on its boards.
        const helmY = deck.helmUp ? baseY + 0.12 + deck.helmUp : baseY;
        transitActors.push({
          id: `transit-driver:${v.id}`,
          name: `${v.label} Operator`,
          kind: 'npc',
          roomId: 'street',
          x: helmWorld.x,
          y: helmY,
          z: helmWorld.z,
          floorY: helmY,
          yawRad: v.yawRad,
          posture: 'sit',
          locomotion: 'idle',
          motion: 'driving',
          wearMode: 'clothed',
          pronouns: 'they',
          doing: `operating ${v.route}`,
          rides: {
            spec: {
              ...RIDES[
                v.mode === 'stagecoach'
                  ? 'stagecoach'
                  : v.mode === 'hover-shuttle'
                    ? 'hover-shuttle'
                    : v.mode === 'tram' || v.mode === 'aether-tram'
                      ? 'tram'
                      : 'bus'
              ]!,
              deck: v.deck,
            },
            at: { ...deck.helm, yaw: 0 },
          },
        });
        // Ambient seated passengers
        for (const p of v.passengers) {
          const seat = deck.seats[p.seatIndex];
          if (!seat) continue;
          const seatWorld = onDeckToWorld(st, seat);
          transitActors.push({
            id: p.id,
            name: p.name,
            kind: 'npc',
            roomId: 'street',
            x: seatWorld.x,
            y: baseY,
            z: seatWorld.z,
            floorY: baseY,
            yawRad: v.yawRad + seat.yaw,
            posture: 'sit',
            locomotion: 'idle',
            wearMode: 'clothed',
            pronouns: 'they',
            doing: `riding ${v.route}`,
            rides: {
              spec: {
                ...RIDES[
                  v.mode === 'stagecoach'
                    ? 'stagecoach'
                    : v.mode === 'hover-shuttle'
                      ? 'hover-shuttle'
                      : v.mode === 'tram' || v.mode === 'aether-tram'
                        ? 'tram'
                        : 'bus'
                ]!,
                deck: v.deck,
              },
              at: { ...seat },
            },
          });
        }
      }
      if (transitActors.length) list = [...list, ...transitActors];
    }
    const { duel } = this;
    if (duel && !duel.set.straw) {
      const { foe } = duel;
      const fighting = {
        x: foe.x,
        z: foe.z,
        yawRad: foe.yawRad,
        posture: 'stand' as const,
        locomotion: 'idle' as const,
        motion: undefined,
        doing: 'sparring',
      };
      const how = duel.lying('them')
        ? { posture: 'lie' as const, motion: 'fallen', doing: 'down' }
        : (duel.on || duel.pacing) && !duel.leaving
          ? { stance: duel.stance('them', duel.set.foe) }
          : { locomotion: 'walk' as const, speedMps: 1.5 };
      list = list.map((n) => (n.id === duel.set.foe ? { ...n, ...fighting, y: this.groundAt(foe.x, foe.z), ...how } : n));
    }
    if (this.tension && !duel) list = this.atOdds(list);
    const other = this.talkingTo && list.find((n) => n.id === this.talkingTo);
    if (!other || other.posture === 'lie') return list;
    // In conversation they turn to you, and stay seated if they were.
    const yawRad = other.posture === 'stand' ? Math.atan2(this.player.x - other.x, this.player.z - other.z) : other.yawRad;
    return list
      .map((n) => (n === other ? { ...n, yawRad, motion: 'talking', locomotion: 'idle' as const } : n))
      .map((n) => {
        if (n.physicalHeightM !== undefined || n.kind === 'peer' || !this.game.world.characters[n.id]) return n;
        const p = occupantProfileForCharacter(this.game, n.id);
        return Math.abs(p.heightM - 1.7) < 0.01 && p.strideScale === 1 ? n : { ...n, physicalHeightM: p.heightM, strideScale: p.strideScale };
      });
  }

  /** Two squared up to each other, or two residents fighting; `t` counts the seconds. */
  private tension: { kind: 'faced' | 'brawl'; with: string[]; mood?: string; look?: boolean; t: number } | null = null;

  /**
   * Someone is face to face with the player (`faced`), two people are at each other (`brawl`), or it is over (null).
   * `look`: it is worth the camera's attention.
   */
  setTension(to: { kind: 'faced' | 'brawl'; with: string[]; mood?: string; look?: boolean } | null): void {
    const now = this.tension;
    if (now && to && now.kind === to.kind && now.with.join() === to.with.join()) return void Object.assign(now, to);
    if (now?.kind === 'brawl') {
      // They stay where the fight has brought them, and go on from there.
      const list = this.atOdds(this.residents.list());
      for (const n of list) if (now.with.includes(n.id)) this.residents.put(n.id, n);
    }
    this.tension = to && { ...to, t: 0 };
    // A fight that is on says for itself how they stand.
    if (!to) this.player.stance = this.duel ? this.player.stance : undefined;
    else if (to.kind === 'faced') this.player.posture = 'stand';
  }

  private atOdds(list: WorldActorState[]): WorldActorState[] {
    const { kind, with: who, mood, t } = this.tension!;
    const upright = { posture: 'stand' as const, locomotion: 'idle' as const, motion: undefined };
    if (kind === 'faced')
      return list.map((n) => {
        if (n.id !== who[0]) return n;
        const yawRad = Math.atan2(this.player.x - n.x, this.player.z - n.z);
        const ready = mood === 'scared' ? { motion: 'idle' } : { stance: squaredUp(t, mood === 'angry') };
        return { ...n, ...upright, yawRad, doing: 'face to face with you', ...ready };
      });
    const [a, b] = who.map((id) => list.find((n) => n.id === id));
    if (!a || !b) return list;
    // They close on each other from wherever they were, round a point between them.
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const far = Math.hypot(b.x - a.x, b.z - a.z);
    const dir = far > 0.05 ? { x: (b.x - a.x) / far, z: (b.z - a.z) / far } : { x: 1, z: 0 };
    const close = Math.min(1, t / Math.max(0.4, far / 5));
    const half = far / 2 + (0.5 - far / 2) * close;
    return list.map((n) => {
      if (n !== a && n !== b) return n;
      const side = n === a ? 0 : 1;
      const out = side ? half : -half;
      const [x, z] = [mid.x + dir.x * out, mid.z + dir.z * out];
      const yawRad = Math.atan2(side ? -dir.x : dir.x, side ? -dir.z : dir.z);
      const how = close < 1 ? { locomotion: 'walk' as const, speedMps: 2.5 } : { stance: scuffleStance(side, t) };
      return { ...n, ...upright, x, z, y: this.groundAt(x, z), yawRad, doing: 'fighting', ...how };
    });
  }

  /** Eye to eye for as long as nobody walks. */
  private stepTension(dt: number, walking: boolean): boolean {
    if (!this.tension) return false;
    this.tension.t += dt;
    if (this.tension.kind !== 'faced' || this.duel) return true;
    const foe = this.residents.list().find((n) => n.id === this.tension!.with[0]);
    const still = !walking && !this.walkWaypoints.length;
    this.player.stance = foe && still ? squaredUp(this.tension.t + 0.7, false) : undefined;
    if (foe && still)
      this.player.yawRad = stepShortestAngleYaw(this.player.yawRad, Math.atan2(foe.x - this.player.x, foe.z - this.player.z), 7 * dt).yawRad;
    return true;
  }

  /** The bout that is being fought here, if there is one. */
  duel: Duel | null = null;
  /** Sparks, spells and the like, for whichever view is showing. */
  readonly fx = new FightFx();
  private fxAt = '';
  /** 0 to 1: how well their legs carry them. */
  pace = 1;

  /** Where someone to fight is standing; null asks for the nearest straw man. */
  foeSpot(id: string | null): { x: number; z: number; yawRad: number; stand?: { x: number; z: number } } | null {
    if (id) {
      const n = this.residents.list().find((r) => r.id === id);
      return n ? { x: n.x, z: n.z, yawRad: n.yawRad } : null;
    }
    const s = this.strawMan(40);
    return s && { ...s, yawRad: 0 };
  }

  /** A shot goes off: whatever has wings is away. */
  startle(at: { x: number; z: number }): void {
    this.wild.startle(at, 45);
  }

  /** The nearest straw man, or paper one, within so many metres. */
  strawMan(within: number): { x: number; z: number; stand?: { x: number; z: number } } | null {
    if (!this.outside.active) return null;
    const { x, z } = this.player;
    const far = (o: { x: number; z: number }) => Math.hypot(o.x - x, o.z - z);
    const all = this.outside.open.near(x, z, within).flatMap((c) => c.objects.filter((o) => o.kind === 'straw-man' || o.kind === 'target'));
    const near = all.sort((a, b) => far(a) - far(b))[0];
    return near && far(near) <= within ? { x: near.x, z: near.z, stand: near.stand } : null;
  }

  /** Who they are fighting right now, and where. */
  getRival(): { x: number; z: number; yawRad: number } | null {
    if (this.duel) return this.duel.on && !this.duel.leaving ? this.duel.foe : null;
    // The moment before one is seen the same way.
    if (!this.tension?.look) return null;
    const them = this.residents.list().filter((n) => this.tension!.with.includes(n.id));
    if (them.length !== this.tension.with.length) return null;
    const mid = (k: 'x' | 'z') => them.reduce((sum, n) => sum + n[k], 0) / them.length;
    return { x: mid('x'), z: mid('z'), yawRad: them[0]!.yawRad };
  }

  beginDuel(duel: Duel): void {
    if (this.outside.active && this.outside.ride) this.dismount();
    this.duel = duel;
    this.tending = null;
    Object.assign(this.player, { posture: 'stand' as const, motion: undefined });
    if (duel.set.stand && duel.far) return this.setWalkTarget(duel.set.stand.x, duel.set.stand.z);
    const { x, z } = duel.foe;
    const gap = duel.gap(this.player) || 1;
    const close = duel.set.straw ? 1.25 : 1.7;
    if (gap > close && !duel.far) this.setWalkTarget(x + ((this.player.x - x) / gap) * close, z + ((this.player.z - z) / gap) * close);
  }

  endDuel(): void {
    const { duel, player } = this;
    if (duel?.set.play.lies === 'them') {
      // They stay where they fell.
      this.residents.put(duel.set.foe, duel.foe);
      this.duel = null;
    } else if (duel) duel.leaving = true;
    player.stance = undefined;
    if (player.motion === 'fallen') Object.assign(player, { posture: 'stand' as const, motion: undefined });
  }

  /** 0 to 1: how much of someone is hidden from someone else by what stands between them. */
  between(from: { x: number; z: number }, to: { x: number; z: number }): number {
    if (!this.outside.active) return 0;
    const { open } = this.outside;
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    const [low, high] = [open.groundAt(from.x, from.z), open.groundAt(to.x, to.z)];
    let hidden = 0;
    // Not what they are leaning round themselves.
    for (let d = 0.7; d < far - 0.45 && hidden < 0.9; d += 0.3) {
      const k = d / far;
      const [x, z, y] = [from.x + (to.x - from.x) * k, from.z + (to.z - from.z) * k, low + (high - low) * k];
      if (open.solidAt(x, y + 1.3, z)) hidden = 0.9;
      else if (open.solidAt(x, y + 0.65, z)) hidden = Math.max(hidden, 0.5);
    }
    return hidden;
  }

  /** Each keeps facing the other, and the fight moves them both. */
  private stepDuel(dt: number, input: WorldMoveInput): WorldMoveInput {
    const { duel, player: me } = this;
    if (!duel) return input;
    const street = this.outside.active;
    const move = (from: { x: number; z: number }, to: { x: number; z: number }) =>
      street ? this.outside.open.slide(from.x, from.z, to.x, to.z, 0.3) : this.zone.clampPosition(to.x, to.z);
    if (duel.step(dt, me, me.distanceDeltaM ?? 0, move)) this.duel = null;
    if (!this.duel || duel.leaving) return input;
    const down = duel.lying('you');
    me.stance = (duel.on || duel.pacing) && !down ? duel.stance('you', me.id) : undefined;
    if (down) Object.assign(me, { posture: 'lie' as const, motion: 'fallen' });
    if (!duel.on && !duel.pacing) return input;
    this.walkWaypoints = [];
    const { shove } = duel;
    if (shove.x || shove.z) {
      const to = move(me, { x: me.x + shove.x, z: me.z + shove.z });
      Object.assign(me, { x: to.x, z: to.z });
    }
    const still = duel.pacing || duel.set.play.you.phase === 'step' || duel.set.play.lies === 'you';
    return {
      moveX: still ? 0 : input.moveX,
      moveZ: still ? 0 : input.moveZ,
      strafeMode: true,
      facingYawRad: Math.atan2(duel.foe.x - me.x, duel.foe.z - me.z),
    };
  }

  /** In conversation with a resident: walk up to them, then face them. Null when it's over. */
  setTalk(id: string | null): void {
    if (id === this.talkingTo) return;
    this.talkingTo = id;
    if (!id) return;
    if (this.outside.active && this.outside.ride) this.dismount();
    const other = this.residents.list().find((n) => n.id === id);
    if (!other || this.player.posture !== 'stand') return;
    const dx = this.player.x - other.x;
    const dz = this.player.z - other.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1.7) this.setWalkTarget(other.x + (dx / dist) * TALK_GAP, other.z + (dz / dist) * TALK_GAP);
  }

  /** Where the person you're talking with is, if they are here. */
  getTalkPartner(): WorldActorState | null {
    return (this.talkingTo && this.residents.list().find((n) => n.id === this.talkingTo)) || null;
  }

  /** Those who are here to be spoken to, not just leaving. */
  getNpcsPresent(): WorldActorState[] {
    return this.residents.present();
  }

  getCompanionsInRoom(): WorldActorState[] {
    return [...this.companions.values()].filter((c) => c.roomId === this.zone.room.id).map((a) => ({ ...a }));
  }

  getPeersInRoom(): WorldActorState[] {
    return [...this.peers.values()].filter((p) => p.roomId === this.zone.room.id).map((a) => ({ ...a }));
  }

  setCompanions(list: readonly WorldActorState[]): void {
    this.companions.clear();
    for (const item of list) this.companions.set(item.id, { ...item });
  }

  setPeers(list: readonly WorldActorState[]): void {
    this.peers.clear();
    for (const item of list) this.peers.set(item.id, { ...item });
  }

  /** True when the player's body physically fits the given seated/lying station. */
  canSitAt(station?: ActivityStation): boolean {
    if (station?.fits && !furnitureFitsOccupant(station.fits, this.playerProfile())) {
      this.height.notice = "This seat doesn't fit your body — try a bench, stall, or inclusive spot.";
      return false;
    }
    return true;
  }

  setPosture(posture: WorldPosture): void {
    if (posture === 'sit' && !this.outside.active) {
      const near = this.zone.stations.find(
        (s) => (s.posture === 'sit' || s.posture === 'lie') && Math.hypot(s.x - this.player.x, s.z - this.player.z) < 0.9,
      );
      if (near && !this.canSitAt(near)) return;
    }
    this.player.posture = posture;
    if (posture !== 'stand') {
      this.player.locomotion = 'idle';
      this.walkWaypoints = [];
    }
  }

  setWearMode(mode: string): void {
    this.player.wearMode = mode;
  }

  /** Record a seamless walk-in location change without resetting live open-world coordinates. */
  noteWalkInPlace(placeId: string): void {
    this.outside.placeId = placeId;
  }

  /** Synchronize the active Place, RoomDef, Spot, and live NPC positions from `session.game`. */
  syncFromGame(snapPlayerToSpot = false, gameVersion?: number): void {
    const place = this.game.world.places[this.game.player.location];
    if (!place) return;
    const room = currentRoomOf(this.game, place.id) ?? roomsOfPlace(place)[0];
    const out = this.outside;
    const modHouse = place.id.startsWith('house.') ? houseOfPlace(this.game.world, place.id) : undefined;
    const walkInHouse = !!modHouse && out.open.getInteriorMode() !== 'low';
    const modBldg = !modHouse && out.open.getInteriorMode() !== 'low' ? out.open.buildingOf(place.id) : null;
    const walkableModBldg = !!modBldg && !modBldg.solid && !!modBldg.lod?.interiorBuilder;
    const walkInModular = walkableModBldg && out.active && out.open.houseAt(out.x, out.z, this.player.y)?.placeId === place.id;
    if (out.placeId !== place.id) {
      // Seamless threshold walk-in: preserve live player coordinates instead of teleporting.
      if (walkInModular) {
        out.placeId = place.id;
      } else if (walkableModBldg && modBldg?.lod?.interiorBuilder) {
        // Cohesive travel/move into a walkable modular building: keep open-world active and enter its matching room.
        const rooms = modBldg.lod.interiorBuilder().rooms;
        const rm = rooms.find((r) => r.roomId === room?.id) ?? rooms.find((r) => r.level === 0) ?? rooms[0];
        const spot = rm ? out.open.nearestFree((rm.minX + rm.maxX) / 2, (rm.minZ + rm.maxZ) / 2, 0.34) : { x: modBldg.x, z: modBldg.z };
        const up = rm ? Math.max(0, rm.floorY - out.open.groundAt(spot.x, spot.z)) : 0;
        Object.assign(out, {
          placeId: place.id,
          active: true,
          inside: null,
          x: spot.x,
          z: spot.z,
          yawRad: 0,
          up,
          flying: false,
          ride: null,
          legs: {},
          owed: 0,
        });
        snapPlayerToSpot = true;
      } else {
        // The game moved us: arrive inside a walk-in modular house, inside a classic room, or at an open-air entrance.
        const door = room ? null : out.open.doorOf(place.id);
        const lie = walkInHouse && modHouse ? lieOfHouse(this.game.world, modHouse) : null;
        const entry = walkInHouse && modHouse && lie ? houseEntrySpot(this.game.world, modHouse, lie.low, lie.high - lie.low) : null;
        const nearDoor = door && out.active && Math.hypot(door.x - out.x, door.z - out.z) < 20;
        const walkedIn = (!room || walkInHouse) && worldPositionOf(this.game.world)?.room === null && out.active;
        const at = entry
          ? { x: entry.x, z: entry.z }
          : door
            ? nearDoor
              ? { x: out.x, z: out.z }
              : out.open.nearestFree(door.x, door.z, 0.4)
            : { x: 0, z: 0 };
        Object.assign(
          out,
          { placeId: place.id, active: !room || walkInHouse, inside: null },
          walkedIn ? {} : { x: at.x, z: at.z, up: entry ? Math.max(0, entry.y - out.open.groundAt(entry.x, entry.z)) : 0, legs: {}, owed: 0 },
        );
        out.ride = null;
        snapPlayerToSpot = true;
      }
    }
    if (!room || out.active || walkInHouse || walkInModular) {
      out.active = true;
      this.syncOutside(place, snapPlayerToSpot, gameVersion);
      return;
    }
    const fp = floorplanOfPlace(place);
    const fpRoom = fp?.rooms.find((r) => r.room.id === room.id);
    const roomChanged = !this.zone || this.zone.zoneId !== `${place.id}:${room.id}`;
    // Called every frame, so only rebuild when the room, its furniture, or plumbing state changed.
    const stuck = room.tags?.includes('tunnel') && blockedSewer(this.game.world, sewerDistrict(place.id) ?? '');
    const sewerDist = sewerDistrict(place.id);
    const roomLats = sewerDist
      ? blockedLateralsIn(this.game.world, sewerDist).filter((b) => (room.tags ?? []).some((t) => parseLateralTag(t)?.placeId === b.placeId))
      : [];
    const kitId = roomKitOf(this.game.world, place)?.id;
    const pipedRoom =
      kitId !== 'medieval' && !place.tags.includes('no-pipes') && (room.kind === 'kitchen' || room.kind === 'bathroom' || room.kind === 'laundry');
    const isBacked = pipedRoom && !!backedAt(this.game.world, place.id);
    const isCold = pipedRoom && !hotWaterAt(this.game.world, place.id).hot;
    const climate = room.kind !== 'sewer' && room.kind !== 'cave' ? indoorClimate(this.game.world, place.id) : null;
    const owned = [
      ...roomFurniture(this.game, place.id).filter((f) => f.roomId === room.id),
      ...(stuck ? [{ id: BLOCKAGE, slot: BLOCKAGE, name: 'a blockage', roomId: room.id }] : []),
      ...roomLats.map((b) => ({
        id: `sewer-lateral-blocked:${b.placeId}`,
        slot: `sewer-lateral-blocked:${b.placeId}`,
        name: b.placeName,
        roomId: room.id,
      })),
      ...(isBacked ? [{ id: 'drain-backup', slot: 'drain-backup', name: 'backed-up drain', roomId: room.id }] : []),
      ...(isCold ? [{ id: 'boiler-cold', slot: 'boiler-cold', name: 'cold boiler', roomId: room.id }] : []),
      ...(climate?.fireLit ? [{ id: 'climate:fire-lit', slot: 'climate:fire-lit', name: 'lit fire', roomId: room.id }] : []),
      ...(climate?.spaceHeaterOn ? [{ id: 'climate:space-heater', slot: 'climate:space-heater', name: 'space heater', roomId: room.id }] : []),
      ...(climate?.windowAcOn ? [{ id: 'climate:window-ac', slot: 'climate:window-ac', name: 'window ac', roomId: room.id }] : []),
      ...(climate?.heatingActive ? [{ id: 'climate:heat-active', slot: 'climate:heat-active', name: 'heating', roomId: room.id }] : []),
      ...(climate?.coolingActive ? [{ id: 'climate:cool-active', slot: 'climate:cool-active', name: 'cooling', roomId: room.id }] : []),
    ];
    const banners = bannersIn(this.game, place, room);
    const trad = resolveBuildingTradition(this.game, place.id);
    const arch = isStandardTradition(trad) ? undefined : architectureForTradition(trad);
    const tradFits = isStandardTradition(trad) ? undefined : { acceptedFits: trad.acceptedFits, inclusive: trad.inclusive };
    const key = `${place.id}:${room.id}:${room.kind}:${place.name}:${trad.id}:${owned.map((f) => stampOf(f)).join(',')}:${layoutStamp(this.game.world, place.id, room.id)}:${banners.map((b) => b.main).join(',')}`;
    if (key !== this.zoneKey) {
      this.zone = buildInteriorZone(
        place,
        room,
        fpRoom,
        owned,
        kitId,
        banners,
        shopFullnessOf(this.game.world, place.id),
        arch,
        tradFits,
        furnitureBookOf(this.game.content),
        belongingsOf(this.game, place.id, kitId),
      );
      this.zoneKey = key;
      this.bare = null;
    }
    this.setTables();
    this.player.roomId = room.id;
    if (roomChanged) this.acting = null;

    const curSpot = currentSpotOf(this.game, place.id);
    if (roomChanged || snapPlayerToSpot) {
      this.player.vx = 0;
      this.player.vz = 0;
      this.walkWaypoints = [];
      const spotEntry = this.zone.spots.find((s) => s.spot.id === curSpot?.id) ?? this.zone.spots[0];
      const safe = this.zone.clampPosition(spotEntry?.x ?? 0, spotEntry?.z ?? 0);
      this.player.x = safe.x;
      this.player.z = safe.z;
      this.player.spotId = spotEntry?.spot.id;
      this.player.posture = postureFromSpot(spotEntry?.spot);
      this.player.locomotion = 'idle';
      this.noteInside();
    }

    this.residents.syncRoom(place.id, this.zone, (from, to) => this.pathBetween(from, to));
  }

  /** A chess set on a table is somewhere to play chess, until it's picked up again. */
  private setTables(): void {
    const { groundItems: ground, containers: items } = this.game.world.flags;
    if (this.bare && this.bare.ground === ground && this.bare.items === items) return;
    const zone = this.bare?.zone ?? this.zone;
    this.bare = { zone, ground, items };
    const here = groundPiles(this.game).filter((p) => p.up && p.place === this.game.player.location && p.room === zone.room.id);
    const games = tableGames(zone, here);
    this.zone = games.length ? { ...zone, stations: [...zone.stations, ...games] } : zone;
  }

  private roomNow: { from: object; room: string; now: RoomNow } | null = null;
  /** The room the player is in, with what stands in it. Null out of doors. */
  getRoomNow(): RoomNow | null {
    if (!this.outside.active) {
      const { plan, room, portals } = this.zone;
      if (!plan) return null;
      if (this.roomNow?.from === plan) return this.roomNow.now;
      const { x, z, w, d } = plan.floor;
      const now: RoomNow = {
        place: this.game.player.location,
        room: room.id,
        name: room.name,
        kind: room.kind,
        floor: floorKind(plan.theme),
        rug: plan.rug && { x: plan.rug.x - x, z: plan.rug.z - z, w: plan.rug.w, d: plan.rug.d },
        mid: { x, y: 0, z },
        w,
        d,
        standing: standingIn(plan, (id) => this.labelOf(id)),
        unplaced: plan.unplaced ?? [],
        lifted: plan.lifted ?? [],
        doors: portals.map((p) => ({ x: p.x - x, z: p.z - z })),
        inset: 0.02,
        // Its stairs have a strip of their own beside it.
        built: [],
      };
      this.roomNow = { from: plan, room: room.id, now };
      return now;
    }
    const { open } = this.outside;
    const at = open.buildingAt(this.player.x, this.player.z, this.player.y);
    const built = at?.obj?.lod?.interiorBuilder?.();
    const has = built ?? at?.furnished;
    const place = at?.room.placeId;
    if (!at || !has || !place) return null;
    const { room } = at;
    if (this.roomNow?.from === has && this.roomNow.room === room.roomId) return this.roomNow.now;
    const mid = { x: (room.minX + room.maxX) / 2, y: room.floorY, z: (room.minZ + room.maxZ) / 2 };
    const here = <T extends { roomId: string }>(list: readonly T[] | undefined): T[] => (list ?? []).filter((p) => p.roomId === room.roomId);
    const flip = at.obj?.blueprint?.front === 'north' ? -1 : 1;
    const inside = (p: { x: number; z: number }) => Math.abs(p.x - mid.x) < (room.maxX - room.minX) / 2 + 0.4 && Math.abs(p.z - mid.z) < (room.maxZ - room.minZ) / 2 + 0.4; // prettier-ignore
    const doors = built
      ? (built.doorsByRoom.get(room.roomId) ?? []).map((p) => ({ x: at.obj!.x + flip * p.x, z: at.obj!.z + flip * p.z }))
      : open.near(mid.x, mid.z, 20).flatMap((c) => c.houseDoors ?? []);
    const now: RoomNow = {
      place,
      room: room.roomId,
      name: room.roomName,
      kind: room.kind,
      floor: this.floorOf(place, room, at.obj?.blueprint?.kit),
      rug: null,
      mid,
      w: room.maxX - room.minX,
      d: room.maxZ - room.minZ,
      standing: here(has.standing),
      unplaced: here(has.unplaced),
      lifted: here(has.lifted),
      doors: doors.filter(inside).map((p) => ({ x: p.x - mid.x, z: p.z - mid.z })),
      // Half the thickness of the walls of a house that was built.
      inset: built ? 0.02 : 0.12,
      built: here(has.builtIn).map((b) => ({
        x: (b.minX + b.maxX) / 2 - mid.x,
        z: (b.minZ + b.maxZ) / 2 - mid.z,
        w: b.maxX - b.minX,
        d: b.maxZ - b.minZ,
        label: b.label,
        ...(b.way ? { way: true } : {}),
      })),
    };
    this.roomNow = { from: has, room: room.roomId, now };
    return now;
  }
  private floorOf(placeId: string, room: { roomId: string; roomName: string; kind: string }, kit?: string): string {
    const place = this.game.world.places[placeId];
    const def = place && roomsOfPlace(place).find((r) => r.id === room.roomId);
    return floorKind(
      roomTheme(
        resolveRoomTemplateKind(place, def ?? { id: room.roomId, name: room.roomName, kind: room.kind, description: '' }),
        kit && kit !== 'modern' ? (kit as WorldKitId) : null,
      ),
    );
  }
  private labelOf(id: string): string | undefined {
    const def = furnitureDefOf<{ id: string; slot: string; name: string }>(this.game, id);
    return def ? furnitureLabel(this.game, id, def.name) : draftIn(this.game.world)?.extra?.get(id)?.name;
  }
  /** Pieces that belong in the room the player is in but find no room there. */
  getUnplaced(): readonly Unplaced[] {
    return this.getRoomNow()?.unplaced ?? [];
  }
  private inHand: { from: readonly PlacedProp[]; made: Map<string, LooseThing> } = { from: [], made: new Map() };
  /** Furniture that is being moved about at this moment, where it is. */
  private liftedThings(): LooseThing[] {
    const now = this.getRoomNow();
    if (!now?.lifted.length) return [];
    const moving = liftedNow(this.game.world, now.place, now.room);
    const { mid } = now;
    return now.lifted.flatMap((p): LooseThing[] => {
      const key = p.piece!.key;
      const lies = liesAt(p.piece!);
      const pose = moving.get(key) ?? (lies && { x: lies.x, z: lies.z, turn: 0, up: lies.y, q: lies.q });
      if (!pose) return [];
      if (pose.q) return [this.lyingThing(now, p, pose, pose.q)];
      const at = { x: mid.x + pose.x, y: mid.y + p.y + (pose.up ?? 0), z: mid.z + pose.z, yawRad: (pose.turn * Math.PI) / 180 };
      const known = this.inHand.made.get(key);
      const same = known && this.inHand.from.includes(p);
      if (!same && this.inHand.from !== now.lifted) this.inHand = { from: now.lifted, made: new Map() };
      // The same object as long as it stays where it is, so that nothing is drawn again for it.
      if (same && known.x === at.x && known.y === at.y && known.z === at.z && known.yawRad === at.yawRad) return [known];
      const size = madeSize(p);
      const parts = same ? known.parts : turnParts(spinParts(p.parts, -(p.spin ?? 0)), -p.turns);
      const thing: LooseThing = {
        key: same ? known.key : `piece:${key}:${++this.pieces}`,
        kind: 'piece',
        id: key,
        label: '',
        ...at,
        ...size,
        h: p.h,
        parts,
      };
      this.inHand.made.set(key, thing);
      return [thing];
    });
  }
  /** A piece that falls or has fallen, the way it lies. */
  private lyingThing(now: RoomNow, p: PlacedProp, pose: PieceAt, q: Quat): LooseThing {
    const key = p.piece!.key;
    if (this.inHand.from !== now.lifted && !this.inHand.from.includes(p)) this.inHand = { from: now.lifted, made: new Map() };
    const known = this.inHand.made.get(key);
    const was = known?.lie ? this.lay.get(known) : undefined;
    if (known && was && was.p === p && was.x === pose.x && was.y === pose.up && was.z === pose.z && was.q.every((v, i) => v === q[i])) return known;
    const parts = was?.p === p ? known!.parts : [...madeParts({ ...p, made: undefined })];
    const { lie, w, h, d } = lieOf(parts, q);
    const { mid } = now;
    const thing: LooseThing = {
      key: was?.p === p ? known!.key : `piece:${key}:${++this.pieces}`,
      kind: 'piece',
      id: key,
      label: '',
      x: mid.x + pose.x - lie.x,
      y: mid.y + pose.up! - lie.y,
      z: mid.z + pose.z - lie.z,
      yawRad: 0,
      ...{ lie, w, h, d, parts },
    };
    this.lay.set(thing, { p, x: pose.x, y: pose.up!, z: pose.z, q: [...q] });
    this.inHand.made.set(key, thing);
    return thing;
  }
  private readonly lay = new WeakMap<LooseThing, { p: PlacedProp; x: number; y: number; z: number; q: Quat }>();
  private pieces = 0;
  private smallNow: { now: RoomNow; list: readonly LooseThing[] } | null = null;
  /** The small things on the furniture of this room that nobody has touched yet. They are drawn as part of it. */
  getSmallThings(): readonly LooseThing[] {
    const now = this.getRoomNow();
    if (!now) return [];
    if (this.smallNow?.now !== now) this.smallNow = { now, list: now.standing.flatMap((p) => (p.fallen ? [] : smallOn(this.game, now, p))) };
    const moving = liftedNow(this.game.world, now.place, now.room);
    if (!moving.size) return this.smallNow.list;
    // On furniture that is being moved about, they are where that is. What falls has shaken them off.
    return now.standing.flatMap((p) => {
      const pose = moving.get(p.key);
      if (pose?.q) return [];
      return smallOn(this.game, now, pose ? { ...p, x: pose.x, z: pose.z, turn: pose.turn } : p, pose?.up);
    });
  }
  /** Whatever there is to take hold of: what lies about, and what stands on the furniture. */
  getThingsAbout(): readonly LooseThing[] {
    const small = this.getSmallThings();
    return small.length ? [...this.getLooseThings(), ...small] : this.getLooseThings();
  }
  /** One of them becomes a thing of its own, where it is at this moment. Returns it as it lies there now. Changes the game. */
  loosen(t: LooseThing): LooseThing | null {
    if (!t.small) return t;
    const now = this.getRoomNow();
    if (!now) return null;
    const yaw = yawed(t.yawRad);
    const from = this.outside.tumbling.lifts(t.id) ?? {
      home: t.small,
      look: lookOf(t.parts),
      x: t.x,
      y: t.y - now.mid.y,
      z: t.z,
      tilt: yaw,
      up: true as const,
    };
    const [id] = loosen(this.game, [from]);
    return (id && this.getLooseThings().find((q) => q.kind === 'item' && q.id === id)) || null;
  }

  private modularSurfacesForRoom(room: HouseRoomZone): Surface[] {
    const bAt = this.outside.open.buildingAt((room.minX + room.maxX) / 2, (room.minZ + room.maxZ) / 2, room.floorY);
    const built = bAt?.obj?.lod?.interiorBuilder?.().surfaces.filter((s) => s.roomId === room.roomId) ?? [];
    return built;
  }

  /** The tables, counters and other tops in this room. */
  getSurfaces(): readonly Surface[] {
    if (this.outside.active) {
      const bAt = this.outside.open.buildingAt(this.player.x, this.player.z, this.player.y);
      return bAt ? this.modularSurfacesForRoom(bAt.room) : [];
    }
    return surfacesOf(this.zone.plan);
  }

  /** The street around the player, shaped like a room so every stage can use it the same way. */
  private syncOutside(place: Place, snap: boolean, gameVersion?: number): void {
    const out = this.outside;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const interiorMode = out.open.getInteriorMode();
    let refreshed = false;
    if (
      snap ||
      gameVersion === undefined ||
      gameVersion !== this.lastSyncVersion ||
      interiorMode !== this.lastSyncInteriorMode ||
      nowMs - this.lastRefreshMs > 1000
    ) {
      this.lastSyncVersion = gameVersion;
      this.lastSyncInteriorMode = interiorMode;
      this.lastRefreshMs = nowMs;
      refreshed = true;
      if (out.open.refresh()) {
        this.things = null;
        if (
          out.open.blocked(
            out.ride ? out.x : this.player.x,
            out.ride ? out.z : this.player.z,
            0.3,
            out.ride ? out.ride.state.y : this.height.aloft || this.height.diving || out.up > 0.3 ? this.height.y : undefined,
            (out.ride && byOf(out.ride)) ?? this.byNow(),
          )
        )
          snap = true;
      }
    }
    this.zoneKey = '';
    this.bare = null;
    if (snap || this.zone?.kind !== 'exterior') {
      this.walkWaypoints = [];
      Object.assign(this.player, {
        x: out.x,
        y: out.open.groundAt(out.x, out.z) + out.up,
        z: out.z,
        yawRad: out.yawRad,
        vx: 0,
        vz: 0,
        locomotion: 'idle',
        posture: 'stand',
        spotId: undefined,
      });
      if (out.ride?.spec.deck) this.standAboard();
    }
    const { x, z } = this.player;
    const zoneId = `outside:${place.id}`;
    const scan = this.lastOutsideScan;
    if (
      !snap &&
      !refreshed &&
      this.zone?.kind === 'exterior' &&
      this.zone.zoneId === zoneId &&
      gameVersion !== undefined &&
      scan &&
      gameVersion === scan.version &&
      interiorMode === scan.interiorMode &&
      Math.hypot(x - scan.x, z - scan.z) <= 0.35 &&
      Math.abs(this.player.y - scan.y) <= 0.35 &&
      nowMs - scan.atMs <= 250
    ) {
      return;
    }
    this.lastOutsideScan = { x, y: this.player.y, z, atMs: nowMs, zoneId, version: gameVersion ?? -1, interiorMode };
    const RANGE = 60;
    const bounds: WorldAABB = { minX: x - RANGE, maxX: x + RANGE, minZ: z - RANGE, maxZ: z + RANGE, heightM: 60 };
    const room: RoomDef = { id: zoneId, name: 'Outside', kind: 'outdoors', description: 'Out on the street.' };
    this.player.roomId = room.id;
    const prev = this.zone?.zoneId === room.id ? this.zone : null;
    const openAir = roomsOfPlace(place).length === 0;
    const roomHere = out.open.houseAt(x, z, this.player.y);
    if (out.open.setInsideHouse(roomHere?.houseId ?? null)) this.things = null;
    const houseStations = out.open.getInteriorMode() !== 'low' ? out.open.houseStationsNear(x, z, this.player.y, 45) : [];
    const baseLabel = roomHere
      ? `${place.id === roomHere.placeId ? place.name : (this.game.world.places[roomHere.placeId ?? '']?.name ?? 'Your house')} · ${roomHere.roomName}`
      : openAir
        ? place.name
        : `Outside ${place.name}`;
    this.residents.syncStreet(
      place.id,
      room.id,
      { x, z },
      out.open,
      openAir ? out.open.doorOf(place.id) : null,
      trafficOf(this.game.world).activeDriverIds(),
      this.townWalls,
    );
    const base: InteriorZone = {
      kind: 'exterior',
      zoneId: room.id,
      label: baseLabel,
      room,
      space: { name: room.name, kind: room.kind, width: RANGE * 2, depth: RANGE * 2, anchors: [], furniture: [] },
      bounds,
      colliders: [],
      portals: out.open.doorsNear(x, z, 30).map((d) => ({
        id: `place:${d.placeId}`,
        label: d.label,
        kind: 'travel' as const,
        x: d.x,
        z: d.z,
        radiusM: d.openAir ? 5 : 1.4,
        targetPlaceId: d.placeId,
      })),
      spots: [],
      stations: houseStations.length
        ? [
            ...(prev?.stations.filter((s) => !s.id.startsWith('house:') && !s.id.startsWith('bldg:') && !s.id.startsWith('set:')) ?? []),
            ...houseStations,
          ]
        : (prev?.stations.filter((s) => !s.id.startsWith('house:') && !s.id.startsWith('bldg:') && !s.id.startsWith('set:')) ?? []),
      plan: null,
      flights: [],
      clampPosition: (px, pz, r = 0.34) => out.open.nearestFree(px, pz, r),
    };
    const tableGameStations = roomHere
      ? (() => {
          const modPlace = roomHere.placeId ?? place.id;
          const modSurfaces = this.modularSurfacesForRoom(roomHere);
          const bAt = out.open.buildingAt(x, z, this.player.y);
          const modProps = bAt?.obj?.lod?.interiorBuilder?.().workProps.filter((p) => p.roomId === roomHere.roomId) ?? [];
          const piles = groundPiles(this.game).filter((p) => p.up && p.place === modPlace && p.room === roomHere.roomId);
          return tableGames(base, piles, modSurfaces, modProps, roomHere.roomId);
        })()
      : [];
    const nextBase = tableGameStations.length ? { ...base, stations: [...base.stations, ...tableGameStations] } : base;
    if (prev) {
      this.zone = nextBase;
      return;
    }
    // Arriving: there may be somewhere to sit.
    let stations: ActivityStation[] = [];
    const door = openAir ? out.open.doorOf(place.id) : null;
    if (door) {
      const bench = out.open
        .near(door.x, door.z, 20)
        .flatMap((c) => c.objects)
        .filter((o) => o.kind === 'bench')
        .sort((a, b) => Math.hypot(a.x - door.x, a.z - door.z) - Math.hypot(b.x - door.x, b.z - door.z))[0];
      if (bench)
        stations = buildRoomActivityStations(place, room, base, roomKitOf(this.game.world, place)?.id).map((s) => ({
          ...s,
          x: bench.x,
          z: bench.z + 0.75,
        }));
    }
    this.zone = { ...base, stations: [...stations, ...houseStations, ...tableGameStations] };
  }

  /** Set a click/tap-to-walk destination in room meters using visibility-graph A* when available. */
  setWalkTarget(targetX: number, targetZ: number): void {
    this.toStairs = false;
    if (this.outside.active) {
      const on = this.getDeck();
      if (on) on.aboard.to = keepOnDeck(on.deck, worldToDeck(on.ride.state, { x: targetX, z: targetZ }));
      if (this.outside.ride) return;
      this.player.posture = 'stand';
      this.walkWaypoints = [{ x: targetX, z: targetZ }];
      return;
    }
    this.player.posture = 'stand';
    this.walkWaypoints = this.pathBetween(this.player, this.zone.clampPosition(targetX, targetZ));
  }

  /** Instant comfort teleport (used by VR locomotion). Clamps to room bounds or walkable open-world ground without mutating RNG/saves. */
  teleportPlayer(targetX: number, targetZ: number): boolean {
    if (!Number.isFinite(targetX) || !Number.isFinite(targetZ)) return false;
    this.toStairs = false;
    this.walkWaypoints = [];
    if (this.outside.active) {
      const open = this.outside.open;
      const clamped = open.solidAt(targetX, this.player.y + 0.5, targetZ, this.diving)
        ? open.nearestFree(targetX, targetZ, this.playerRadius())
        : { x: targetX, z: targetZ };
      if (open.solidAt(clamped.x, this.player.y + 0.5, clamped.z, this.diving)) return false;
      const nextY = open.groundAt(clamped.x, clamped.z);
      const moved = Math.hypot(clamped.x - this.player.x, clamped.z - this.player.z) > 0.01;
      this.player.x = clamped.x;
      this.player.z = clamped.z;
      this.player.y = nextY;
      this.outside.x = clamped.x;
      this.outside.z = clamped.z;
      return moved;
    }
    const clamped = this.zone.clampPosition(targetX, targetZ, this.playerRadius());
    const moved = Math.hypot(clamped.x - this.player.x, clamped.z - this.player.z) > 0.01;
    this.player.x = clamped.x;
    this.player.z = clamped.z;
    this.player.posture = 'stand';
    return moved;
  }

  /** A way through this room around the furniture. */
  private pathBetween(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] {
    const start = this.zone.clampPosition(from.x, from.z);
    const end = this.zone.clampPosition(to.x, to.z);
    const mid = middleOf(this.zone);
    const plan = planCarryPath(walkSpace(this.zone), { ...start, x: start.x - mid, yaw: 0 }, { ...end, x: end.x - mid, yaw: 0 });
    const way = plan && plan.points.length > 1 ? plan.points.slice(1).map((p) => ({ x: p.x + mid, z: p.z })) : [end];
    return [...way, { x: to.x, z: to.z }];
  }

  /** Switch to a connected room and sync `Game` state via `enterRoom`. */
  enterRoomById(roomId: string, spotId?: string): boolean {
    const placeId = this.game.player.location;
    const h = heldOf(this.game.world, this.game.player.id);
    if (h?.room && h.place === placeId && h.room !== roomId) return false;
    if (this.outside.active && !spotId && this.walkIntoBuildingRoom(placeId, roomId)) return true;
    // Fallback for off-map / underground / space-station interiors without a street building.
    this.outside.active = false;
    this.outside.shoving.settle();
    this.outside.placeId = placeId;
    this.outside.ride = null;
    const ok = spotId ? enterSpot(this.game, placeId, roomId, spotId) : enterRoom(this.game, placeId, roomId);
    if (ok) {
      this.portalCooldownSec = 1.0;
      this.syncFromGame(true);
    }
    return ok;
  }

  /** What they have sent out, or null. */
  getDrone(): DroneFlight | null {
    const { outside } = this;
    const sent = outside.active && !outside.ride ? droneOf(this.game.world) : null;
    const kind = sent && droneKind(this.game, sent.kind);
    if (!sent || !kind) outside.drone = null;
    else if (outside.drone?.kind !== kind) {
      outside.drone = new DroneFlight(sent, kind, outside.open);
      if (kind.flies && groundAt(this.game.world)?.air === 'thin') outside.drone.drain = 1.6;
    }
    return outside.drone ?? null;
  }
  /** What the view should follow in place of the player: what they are steering. */
  getFocus(): { x: number; y: number; z: number; yawRad: number } | null {
    const d = this.getDrone();
    return d && { x: d.x, y: d.y, z: d.z, yawRad: d.yaw };
  }
  private droneSeconds = 0;
  private othersDrones: readonly (SeenDrone & { id: string })[] = [];
  /** What the other players have sent out, as last heard. */
  setOthersDrones(list: readonly (SeenDrone & { id: string })[]): void {
    this.othersDrones = list;
  }

  private readonly gaps: number[] = [0, 0];
  /**
   * `step` for all the time since the last picture, in pieces short enough not to walk through a wall. Where pictures are far
   * apart you would go in slow motion otherwise. One long wait among short ones is let go: nobody wants to leap ahead.
   */
  stepSince(gapSeconds: number, given: WorldMoveInput): { moved: boolean; portalTriggered: WorldPortal | null } {
    this.gaps.push(gapSeconds);
    if (this.gaps.length > 5) this.gaps.shift();
    const usual = [...this.gaps].sort((a, b) => a - b)[(this.gaps.length - 1) >> 1]!;
    let left = clamp(gapSeconds, 0.001, Math.max(PIECE_S, Math.min(usual, 0.4)));
    const { zoneId } = this.zone;
    let input = given;
    let moved = false;
    /** How far everybody got in all of it, for their feet. */
    const walked = new Map<string, number>();
    for (let first = true; ; first = false) {
      const res = this.step(Math.min(left, PIECE_S), input);
      moved ||= res.moved;
      left -= PIECE_S;
      const last = left < 0.001 || !!res.portalTriggered || this.zone.zoneId !== zoneId;
      if (first && last) return res;
      for (const who of [this.player, ...this.residents.list()]) {
        walked.set(who.id, (walked.get(who.id) ?? 0) + (who.distanceDeltaM ?? 0));
        if (last) who.distanceDeltaM = walked.get(who.id)!;
      }
      if (last) return { moved, portalTriggered: res.portalTriggered };
      // Pressed once is once.
      input = { ...given, jump: false, fly: false };
    }
  }

  /** Where they are held, as far as the walls of it go, and the last spot they stood on in there. */
  private pen: { key: string; at: { x: number; z: number } } | null = null;
  /** Somebody who is held is where they are held, and stays there however they walk. */
  private keepIn(): void {
    const { outside, player, game } = this;
    const h = heldOf(game.world, game.player.id);
    if (!h || h.place !== game.player.location || game.player.id !== player.id) {
      if (!h) this.letOut();
      return void (this.pen = null);
    }
    const { open } = outside;
    // Out in the yard they go where they like, as far as the fence.
    const yard = h.yard !== undefined ? (open.buildingOf(h.place)?.lod?.interiorBuilder?.().yard ?? null) : null;
    const key = `${h.place}|${h.room ?? ''}|${h.nr ?? 0}|${h.since}|${yard ? 'yard' : h.table !== undefined ? 'table' : ''}`;
    const fresh = this.pen?.key !== key;
    const hold = (at: { x: number; z: number }) => {
      Object.assign(player, { x: at.x, z: at.z, vx: 0, vz: 0 });
      if (outside.active) Object.assign(outside, { x: at.x, z: at.z, ride: null, flying: false });
    };
    if (h.as === 'stocks') {
      // Sat in them, in front of everybody.
      const at = stocksSpot(game, open) ?? this.pen?.at ?? open.doorOf(h.place);
      if (!at) return;
      if (fresh || !outside.active) {
        Object.assign(outside, { active: true, placeId: h.place, x: at.x, z: at.z - 0.36, yawRad: 0, ride: null, up: 0, flying: false });
        this.syncFromGame(true);
        this.height.place(open.groundAt(at.x, at.z));
        this.showHeight();
        this.pen = { key, at: { x: at.x, z: at.z } };
      }
      this.walkWaypoints = [];
      hold({ x: at.x, z: at.z - 0.36 });
      Object.assign(player, { yawRad: 0, posture: 'sit' as const, locomotion: 'idle' as const });
      return;
    }
    if (yard) {
      if (fresh || !within(yard, player, 0.02)) {
        const at = fresh ? { x: (yard.minX + yard.maxX) / 2, z: (yard.minZ + yard.maxZ) / 2 } : this.pen!.at;
        if (fresh) {
          Object.assign(outside, { active: true, placeId: h.place, x: at.x, z: at.z, ride: null, up: 0, flying: false });
          this.syncFromGame(true);
          this.height.place(yard.floorY);
          this.showHeight();
          Object.assign(player, { yawRad: 0, posture: 'stand' as const });
        }
        this.walkWaypoints = [];
        hold(at);
      }
      this.pen = { key, at: { x: player.x, z: player.z } };
      return;
    }
    const table = h.table !== undefined ? tableOf(open, h.place, h.room) : null;
    if (table) {
      // Across from whoever has come.
      if (fresh) {
        Object.assign(outside, { active: true, placeId: h.place, x: table.mine.x, z: table.mine.z, ride: null, up: 0, flying: false });
        this.syncFromGame(true);
        this.height.place(table.mine.y);
        this.showHeight();
        this.pen = { key, at: table.mine };
      }
      this.walkWaypoints = [];
      hold(table.mine);
      const yawRad = Math.atan2(table.theirs.x - table.mine.x, table.theirs.z - table.mine.z);
      Object.assign(player, { yawRad, posture: 'sit' as const, locomotion: 'idle' as const });
      return;
    }
    const cell = () => cellFor(game, player.id, open, this.zone.plan, outside.active);
    const inThere = () => {
      if (!outside.active && h.room && this.zone.room.id !== h.room) return false;
      const c = cell();
      if (c) return within(c, player, 0.02);
      if (!outside.active) return true;
      const at = open.houseAt(player.x, player.z, player.y);
      return at?.placeId === h.place && (!h.room || at.roomId === h.room);
    };
    if (fresh) {
      // Taken there, or a save opened while they were.
      if (!inThere()) {
        const walkable = open
          .buildingOf(h.place)
          ?.lod?.interiorBuilder?.()
          .rooms.some((r) => !h.room || r.roomId === h.room);
        if (!(walkable && this.walkIntoBuildingRoom(h.place, h.room))) this.goInside(h.room);
        const c = cell();
        if (c) {
          hold(c.stand);
          Object.assign(player, { yawRad: Math.atan2(c.out.x, c.out.z), posture: 'stand' as const });
        }
      }
      // Before whoever decides, wherever in there they came in.
      const bench = !h.court ? null : outside.active ? benchOf(open, h.place, h.room) : this.zone.plan && benchIn(this.zone.plan);
      if (bench) {
        hold(outside.active ? bench.dock : this.zone.clampPosition(bench.dock.x, bench.dock.z));
        Object.assign(player, { yawRad: Math.atan2(bench.seat.x - bench.dock.x, bench.seat.z - bench.dock.z), posture: 'stand' as const });
      }
      this.pen = { key, at: { x: player.x, z: player.z } };
    } else if (inThere()) this.pen!.at = { x: player.x, z: player.z };
    else if (!outside.active && h.room && this.zone.room.id !== h.room) this.pen = null;
    else {
      this.walkWaypoints = [];
      hold(this.pen!.at);
    }
  }
  private lookedForBars = false;
  /** The gate is behind them: out at the door, whether they were in there a moment ago or when this was saved. */
  private letOut(): void {
    const { outside, player, game } = this;
    if (!this.pen && this.lookedForBars) return;
    this.lookedForBars = true;
    const place = game.player.location;
    const cells = outside.active ? cellsOf(outside.open, place) : (this.zone.plan?.cells ?? []);
    if (player.posture === 'sit' && this.pen) player.posture = 'stand';
    if (cells.some((c) => within(c, player)) && !this.stepOutside()) this.goInside();
  }
  /** Whether a spot is inside a building the player isn't in: whoever is there has walls round them. */
  behindWalls(x: number, z: number, y: number): boolean {
    if (!this.outside.active) return false;
    const { open } = this.outside;
    const [there, here] = [open.buildingAt(x, z, y), open.buildingAt(this.player.x, this.player.z, this.player.y)];
    const of = (b: typeof there) => b && (b.obj?.id ?? b.room.houseId ?? b.room.placeId);
    return !!there && of(there) !== of(here);
  }
  /** Whether they stand before whoever decides, close enough to be spoken to. */
  atTheBench(): boolean {
    const { outside, player, game } = this;
    const { room } = courtOf(game);
    const here = outside.active ? outside.open.houseAt(player.x, player.z, player.y)?.roomId : this.zone.room.id;
    if (here !== room) return false;
    const bench = outside.active ? benchOf(outside.open, game.player.location, room) : this.zone.plan && benchIn(this.zone.plan);
    return !bench || Math.hypot(player.x - bench.dock.x, player.z - bench.dock.z) < 2.5;
  }
  /** The cell they are locked up in, when that is what holds them. */
  getCell(): Cell | null {
    return cellFor(this.game, this.player.id, this.outside.open, this.zone.plan, this.outside.active);
  }

  step(dtSeconds: number, given: WorldMoveInput, onPortal?: (portal: WorldPortal) => void): { moved: boolean; portalTriggered: WorldPortal | null } {
    this.keepIn();
    const was = { x: this.player.x, z: this.player.z };
    const done = this.stepOnce(dtSeconds, given, onPortal);
    this.keepIn();
    this.wantsOn = Math.hypot(given.moveX ?? 0, given.moveZ ?? 0) > 0.05 || !!given.jump;
    this.tumble(clamp(dtSeconds, 0, 0.1), was);
    return done;
  }
  /** They hold down a key that walks. */
  private wantsOn = false;
  /** What fell, rolls or is kicked aside goes on by itself. */
  private tumble(dt: number, was: { x: number; z: number }): void {
    const { tumbling, pushing } = this.outside;
    const me = this.player;
    const walks = me.posture === 'stand' && !this.outside.ride && !this.flying && dt > 0;
    const [vx, vz] = walks ? [(me.x - was.x) / dt, (me.z - was.z) / dt] : [0, 0];
    // Nobody walks that fast: they were put somewhere else.
    const jumped = Math.hypot(vx, vz) > 12;
    const walker = walks && !jumped ? { x: me.x, y: me.y, z: me.z, vx, vz } : null;
    // Nobody kicks anything from behind the wheel, and where the car stood is no obstacle to the car.
    if (!this.outside.ride || tumbling.active)
      tumbling.step(
        dt,
        this.carriedAlong(this.lyingAbout()),
        () => this.aroundThings(),
        walker,
        pushing.active ? pushing.moving() : [],
        this.outside.active ? '' : this.zone.zoneId,
      );
    if (tumbling.said) [this.height.notice, tumbling.said] = [tumbling.said, null];
    // Out from under what falls: they step back.
    if (tumbling.active && walks) {
      const clear = this.roundPushed(me.x, me.z, this.playerRadius());
      if (clear.x !== me.x || clear.z !== me.z) Object.assign(me, this.outside.active ? this.outside.open.nearestFree(clear.x, clear.z, this.playerRadius()) : this.zone.clampPosition(clear.x, clear.z, this.playerRadius())); // prettier-ignore
    }
    this.knockAbout(dt);
    this.handle(dt, walks && !jumped && Math.hypot(vx, vz) > 0.05);
  }
  private lies: { of: readonly StandingPiece[] | null; boxes: readonly WorldAABB[] } = { of: null, boxes: [] };
  /** Where furniture lies that has fallen over in this room, in world metres. */
  private fallenHere(): readonly WorldAABB[] {
    if (this.outside.tumbling.active) return this.outside.tumbling.obstacles(true);
    const room = this.getRoomNow();
    const standing = room?.standing ?? null;
    if (standing !== this.lies.of)
      this.lies = {
        of: standing,
        boxes: (standing ?? []).flatMap((p) => {
          const at = liesAt(p);
          const on = at && { ...at, x: at.x + room!.mid.x, y: at.y + room!.mid.y, z: at.z + room!.mid.z };
          return on && p.made ? roundLying(lyingBox(p.made(), on), room!.mid.y) : [];
        }),
      };
    return this.lies.boxes;
  }
  /** Who ran into what, and what came down on whom: they stumble, or they fall and get up again. */
  private knockAbout(dt: number): void {
    const { tumbles, tumbling, pushing } = this.outside;
    const me = this.player;
    const { struck } = pushing;
    pushing.struck = null;
    if (struck && !this.duel) {
      const { way, jolt, low, kg, label, pace } = struck;
      const did = tumbles.knock(me, { way, jolt, pace, trips: low && kg > 8, how: 'ran', by: label, where: low ? 'low' : 'middle' });
      if (did === 'falls') this.walkWaypoints = [];
    }
    for (const { who, speed, piece } of tumbling.takeBlows()) {
      const actor = who === 'me' ? me : this.residents.actor(who);
      if (!actor || !piece || actor.rides) continue;
      const { kg, way, high, label } = piece;
      // What falls has the weight of all of it behind it, as far as somebody can give way to it.
      tumbles.knock(actor, {
        way,
        jolt: (speed * kg) / (kg + 70),
        how: 'hit',
        by: label,
        where: high > 1.1 ? 'high' : high > 0.5 ? 'middle' : 'low',
      });
    }
    if (tumbling.active && physicsRulesOf(this.game).body !== 'none')
      for (const t of tumbling.threats(this.residents.list().filter((a) => a.posture !== 'lie'))) {
        // Most see it coming; some have their mind on something else.
        const slow = (hashText(t.id) % 4 === 0 ? 0.7 : 0.12) + (this.residents.actor(t.id)!.posture === 'sit' ? 0.5 : 0);
        this.residents.dodge(t.id, this.outside.active ? this.outside.open.nearestFree(t.x, t.z, 0.3) : this.zone.clampPosition(t.x, t.z, 0.3), slow);
      }
    // Animals hear it before anybody sees it.
    if (tumbling.active)
      for (const t of tumbling.threats(this.herdNow.filter((a) => a.h < 1.2)))
        this.herd.startle(t.id, this.outside.active ? this.outside.open.nearestFree(t.x, t.z, 0.25) : this.zone.clampPosition(t.x, t.z, 0.25));
    if (!tumbles.active) return;
    // Also those who are steady again with this step.
    const all = tumbles.all;
    tumbles.step(dt, this.wantsOn ? me.id : null);
    const street = this.outside.active;
    const ground = (x: number, z: number, from: { x: number; z: number }) => {
      const r = this.playerRadius();
      const to = this.roundPushed(x, z, r);
      const at = street ? this.outside.open.slide(from.x, from.z, to.x, to.z, r) : this.zone.clampPosition(to.x, to.z, r);
      return { x: at.x, y: this.groundAt(at.x, at.z), z: at.z };
    };
    for (const id of all) {
      const mine = id === me.id;
      const actor = mine ? me : this.residents.actor(id);
      if (!actor) {
        tumbles.forget(id);
        continue;
      }
      const down = tumbles.isDown(id);
      if (down && !mine) this.residents.hold(id, true);
      tumbles.show(actor, ground, dt);
      if (down && !tumbles.isDown(id) && !mine) this.residents.hold(id, false);
      if (down && mine && street) Object.assign(this.outside, { x: me.x, z: me.z, yawRad: me.yawRad });
    }
  }
  /** Standing about for a while at something as high as a table, their hands come to rest on it; off balance they catch hold of it at once. */
  private idleFor = 0;
  private restsOn: { x: number; y: number; z: number } | null = null;
  private resting(dt: number, still: boolean): HandsAt | null {
    const reels = this.outside.tumbles.unsteady(this.player.id) > 0.25;
    if (!still && !reels) {
      this.idleFor = 0;
      this.restsOn = null;
      return null;
    }
    const was = this.idleFor;
    this.idleFor += dt;
    if ((was <= LEANS_AFTER_S && this.idleFor > LEANS_AFTER_S) || (reels && !this.restsOn)) {
      const room = this.getRoomNow();
      const at = this.outside.pushing.restSpot(this.player, this.playerRadius(), room);
      this.restsOn = at && room && { x: at.x + room.mid.x, y: at.y + room.mid.y, z: at.z + room.mid.z };
    }
    const on = this.restsOn;
    if (!on) return null;
    const me = this.holder();
    const [c, s, k] = [Math.cos(me.yawRad), Math.sin(me.yawRad), me.size ?? 1];
    const [x, z] = [on.x - me.x, on.z - me.z];
    const at = { x: (x * c - z * s) / k, y: (on.y - me.y) / k, z: (z * c + x * s) / k };
    if (Math.abs(at.x) > 0.35 || at.z < 0.1 || at.z > 0.75) return null;
    return { left: { ...at, x: at.x + 0.19 }, right: { ...at, x: at.x - 0.19 }, strain: 0.16 };
  }
  private armsFor = 0;
  /** Where their hands were on furniture, and how long they still follow it after a push or a throw. */
  private letsGo: { at: HandsAt | null; left: number } = { at: null, left: 0 };
  /** What they have in their hands goes along, and their arms with it. */
  private handle(dt: number, walking: boolean): void {
    const { hands, pushing, shoving, ride } = this.outside;
    const me = this.player;
    const free =
      me.posture === 'stand' && !ride && !this.flying && !this.swimming && !this.duel && !this.climbing && !me.stance && !me.motion && !pushing.hold;
    // How strong they are changes slowly.
    if (hands.busy && (this.armsFor += dt) > 5) {
      this.armsFor = 0;
      this.gather();
    }
    hands.step(dt, free ? this.holder() : null, () => this.handsEnv());
    if (hands.notice) [this.height.notice, hands.notice] = [hands.notice, null];
    const face = walking ? null : hands.facing();
    if (face !== null) {
      me.yawRad = stepShortestAngleYaw(me.yawRad, face, dt * 7).yawRad;
      if (this.outside.active) this.outside.yawRad = me.yawRad;
    }
    this.strain += ((pushing.hold ? pushing.strain : 0) - this.strain) * (1 - Math.exp(-dt * 7));
    if (pushing.hold) this.letsGo = { at: this.handsOnPiece(), left: 0 };
    if (pushing.sent) [pushing.sent, this.letsGo.left] = [false, 0.35];
    this.letsGo.left = Math.max(0, this.letsGo.left - dt);
    const at =
      this.letsGo.left && this.letsGo.at
        ? outward(this.letsGo.at, this.letsGo.left / 0.35)
        : free
          ? hands.reach()
          : pushing.hold
            ? this.handsOnPiece()
            : shoving.hold
              ? HANDS_ON_CART
              : null;
    const leans = this.resting(dt, !at && free && !walking);
    if (at ?? leans) me.hands = (at ?? leans)!;
    else if (me.hands) delete me.hands;
    this.fx.marks = this.throwMarks();
  }
  /** The way a throw would go: dots through the air, and a ring where it comes down. */
  private throwMarks(): Blob[] {
    const line = this.outside.hands.line() ?? this.pieceLine();
    if (!line) return [];
    const above = (p: { x: number; y: number; z: number }) => ({ x: p.x, y: p.y - this.groundAt(p.x, p.z), z: p.z });
    const end = line.at(-1)!;
    return [
      ...line.slice(1, -1).map((p, i) => ({ ...above(p), r: 0.022 + 0.0005 * i, c: '#ffe2a0', a: 0.95 })),
      { ...above(end), r: 0.17, c: '#f59e0b', a: 0.55, flat: true },
      { ...above(end), r: 0.07, c: '#fff3d0', a: 0.95, flat: true },
    ];
  }
  private pieceLine(): { x: number; y: number; z: number }[] | null {
    const { pushing } = this.outside;
    const aim = pushing.aiming ? pushing.aim(this.holdInput()) : null;
    const room = aim && this.getRoomNow();
    if (!aim || !room) return null;
    const around = this.aroundThings();
    const under = (x: number, z: number, from: number) => topUnder(around, x, z, from, room.mid.y);
    return flight(aim.from, aim.v, 9.81 * this.might.gravity, aim.h, under, (x, y, z) => this.inWall(x, y, z));
  }
  /** How big they are drawn, next to an ordinary grown-up: the stage says so when it isn't by their height. */
  handSize: number | null = null;
  private holder(): Holder {
    const { x, y, z, yawRad, physicalHeightM } = this.player;
    return { x, y, z, yawRad, size: this.handSize ?? (physicalHeightM ?? 1.7) / 1.7 };
  }
  private handsOnPiece(): HandsAt | null {
    const { pushing } = this.outside;
    const on = pushing.gripNow();
    const room = on && this.getRoomNow();
    if (!on || !room) return null;
    const me = this.holder();
    const [c, s, k] = [Math.cos(me.yawRad), Math.sin(me.yawRad), me.size ?? 1];
    const [x, z] = [room.mid.x + on.x - me.x, room.mid.z + on.z - me.z];
    const at = { x: (x * c - z * s) / k, z: (z * c + x * s) / k };
    const y = (room.mid.y + on.y - me.y) / k;
    const wide = on.wide / k;
    return { left: { x: at.x + wide, y, z: at.z }, right: { x: at.x - wide, y, z: at.z }, strain: this.strain, load: on.load };
  }
  /** How hard they push or pull, as it shows: nobody throws their weight about in an instant. */
  private strain = 0;
  private handsEnv(): HandsEnv {
    if (this.might.age === Infinity) this.gather();
    let around: Around | null = null;
    return {
      around: () => (around ??= this.aroundThings()),
      things: this.getThingsAbout(),
      outside: this.outside.active,
      lift: this.might.lift,
      blocked: (x, y, z) => this.inWall(x, y, z),
    };
  }
  /** Whether a thing that flies would hit a wall there. */
  private inWall(x: number, y: number, z: number): boolean {
    const room = this.getRoomNow();
    if (room) return Math.abs(x - room.mid.x) > room.w / 2 - room.inset || Math.abs(z - room.mid.z) > room.d / 2 - room.inset;
    return this.outside.active && this.outside.open.boxesNear(x, z, 0.1).some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && y > b.y0 && y < b.y1); // prettier-ignore
  }
  /** Changes whenever something in their hands or about them has moved. */
  get handled(): string {
    const { hands, tumbling, tumbles } = this.outside;
    const at = this.player.hands;
    const fine = (p?: { x: number; y: number; z: number }) => (p ? `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}` : '');
    const end = this.fx.marks.at(-1);
    return `${tumbles.stirred}|${tumbling.stirred}|${hands.busy}|${fine(at?.left)}|${fine(at?.right)}|${(at?.strain ?? 0).toFixed(2)}|${end ? `${end.x.toFixed(2)},${end.z.toFixed(2)}` : ''}`;
  }
  getHands(): Hands {
    return this.outside.hands;
  }
  /** What hands need to know about the world just now. */
  getHandsEnv(): HandsEnv {
    return this.handsEnv();
  }
  private aroundThings(): Around {
    const now = this.getRoomNow();
    const { open } = this.outside;
    return {
      room: now && { id: now.room, place: now.place, mid: now.mid, w: now.w, d: now.d, inset: now.inset, standing: now.standing, built: now.built },
      surfaces: this.getSurfaces(),
      small: () => this.getSmallThings(),
      ground: (x, z) => (this.outside.active ? open.groundAt(x, z) : 0),
      boxes: (x, z, r) => (this.outside.active ? open.boxesNear(x, z, r) : []),
      free: (x, z) => (this.outside.active ? open.nearestFree(x, z, 0.06) : this.zone.clampPosition(x, z, 0.06)),
      people: () =>
        [...this.residents.list(), ...this.peers.values()].filter(
          (a) => a.posture !== 'lie' && Math.hypot(a.x - this.player.x, a.z - this.player.z) < 14,
        ),
    };
  }
  private stepOnce(
    dtSeconds: number,
    given: WorldMoveInput,
    onPortal?: (portal: WorldPortal) => void,
  ): { moved: boolean; portalTriggered: WorldPortal | null } {
    const drone = this.getDrone();
    this.droneSeconds += dtSeconds;
    if (!drone) {
      if (this.steersDrone) this.player.motion = undefined;
      this.steersDrone = false;
      return this.stepSelf(dtSeconds, given, onPortal);
    }
    // They stand where they are, and it goes instead.
    const { moveX: x = 0, moveZ: z = 0, rise = 0, sprint } = given;
    const went = drone.step(
      clamp(dtSeconds, 0, 0.1),
      { x, z, rise, hurry: !!sprint, face: given.strafeMode ? given.facingYawRad : undefined },
      this.outside.open,
      this.player,
    );
    if (drone.notice) [this.height.notice, drone.notice] = [drone.notice, null];
    const res = this.stepSelf(dtSeconds, {}, onPortal);
    this.steersDrone = !this.player.motion || this.player.motion === 'steering';
    if (this.steersDrone) this.player.motion = this.player.locomotion === 'idle' ? 'steering' : undefined;
    return { ...res, moved: res.moved || went };
  }
  private steersDrone = false;
  /** Advance player physics, click-to-walk pathing, smooth turning, wall collisions, and doorway portal triggers. */
  private stepSelf(
    dtSeconds: number,
    given: WorldMoveInput,
    onPortal?: (portal: WorldPortal) => void,
  ): { moved: boolean; portalTriggered: WorldPortal | null } {
    this.leaned = false;
    const done = this.stepBody(dtSeconds, given, onPortal);
    // Busy with something else: what they let go of still comes to rest.
    if (!this.leaned && this.outside.pushing.active) {
      this.outside.pushing.letGo();
      this.lean(clamp(dtSeconds, 0, 0.1), null);
    }
    const room = this.outside.pushing.hold?.with.length ? this.getRoomNow() : null;
    this.residents.lead(room ? this.outside.pushing.helpers(room) : [], (a, b) =>
      this.outside.active ? this.outside.pushing.around(a, b, this.getRoomNow()) : this.pathBetween(a, b),
    );
    return done;
  }
  private leaned = false;
  /** Furniture in the way of somebody who keeps walking: it gives, if they are strong enough. */
  private lean(dt: number, go: { x: number; z: number } | null, grip = 1): Pushed | null {
    this.leaned = true;
    const { pushing } = this.outside;
    if (!go && !pushing.active && !pushing.hold) return null;
    const room = this.getRoomNow();
    if (!room && !pushing.active) return null;
    if (go && (this.might.age += dt) > 1) this.gather();
    const tired = this.might.left < 2;
    const input = this.pushInput(room, go && !tired ? go : null, grip);
    const at = pushing.step(dt, input);
    if (pushing.notice) [this.height.notice, pushing.notice] = [pushing.notice, null];
    return at;
  }
  private pushInput(room: RoomNow | null, go: { x: number; z: number } | null, grip = 1): PushInput {
    return {
      room,
      me: { x: this.player.x, z: this.player.z, r: this.playerRadius() },
      go,
      pace: Math.hypot(this.player.vx ?? 0, this.player.vz ?? 0),
      // Whoever slips has less to push with.
      force: { push: this.might.push * Math.min(1, grip), pull: this.might.pull * Math.min(1, grip), lift: this.might.lift },
      gravity: this.might.gravity,
      others: room ? this.peopleIn(room) : [],
      floor: Math.max(0.25, this.getFooting().grip),
      things: () => this.getLooseThings(),
    };
  }
  private holdInput(): PushInput {
    if (this.might.age === Infinity) this.gather();
    return this.pushInput(this.getRoomNow(), null);
  }
  /** Furniture they stand at and could take hold of. */
  pieceInReach(): { key: string; label: string; x: number; z: number; fallen?: true } | null {
    if (this.player.posture !== 'stand') return null;
    const { pushing } = this.outside;
    const [room, r] = [this.getRoomNow(), this.playerRadius()];
    const lies = pushing.fallenInReach(this.player, r, room);
    return lies ? { ...lies, fallen: true } : pushing.inReach(this.player, r, room);
  }
  /** Get up again what has fallen over in front of them. Returns why not. */
  standUpPiece(): string | null {
    const it = this.pieceInReach();
    return it?.fallen ? this.outside.pushing.standUp(it.key, this.holdInput()) : 'It’s out of reach.';
  }
  /** Push over what they hold. Returns why not. */
  pushOverPiece(): string | null {
    return this.outside.pushing.pushOver(this.holdInput());
  }
  /** Get ready to throw what they carry, and let it fly. Returns why not. */
  windUpPiece(): string | null {
    return this.outside.pushing.windUp(this.holdInput());
  }
  throwPiece(): void {
    this.outside.pushing.throwIt(this.holdInput());
  }
  grabPiece(): boolean {
    return this.outside.pushing.grab(this.player, this.playerRadius(), this.getRoomNow());
  }
  /** Lift what they hold, or put it down again. Returns why not. */
  liftPiece(): string | null {
    return this.outside.pushing.lift(this.holdInput());
  }
  /** What they hold, for the screen. */
  getHolding(): HoldNow | null {
    return this.outside.pushing.hold ? this.outside.pushing.holding(this.holdInput()) : null;
  }
  /** Ask somebody here to take the other end. */
  askToHelp(id: string): boolean {
    const input = this.holdInput();
    const who = input.others.find((o) => o.id === id);
    return !!who?.helps && this.outside.pushing.join({ id, name: who.name ?? '', force: who.helps }, input);
  }
  private peopleIn(room: RoomNow): Someone[] {
    const near = (a: WorldActorState) =>
      Math.abs(a.x - room.mid.x) < room.w / 2 &&
      Math.abs(a.z - room.mid.z) < room.d / 2 &&
      (!this.outside.active || Math.abs(a.y - room.mid.y) < 1.5);
    return [...this.residents.list(), ...this.peers.values()].filter(near).map((a) => {
      const down = a.posture === 'sit' || a.posture === 'lie';
      // A friend with nothing better to do puts a shoulder to it.
      const willing = a.kind === 'peer' ? !down && a.locomotion === 'idle' : lendsAHand(this.game, a.id);
      return { id: a.id, x: a.x, z: a.z, down, ...(a.kind === 'peer' ? {} : { name: a.name }), ...(willing ? { helps: this.might.helps } : {}) };
    });
  }
  /** Out of furniture that is on the move: the room doesn't know about it until it stands again. */
  private roundPushed(x: number, z: number, r: number): { x: number; z: number } {
    const { pushing, tumbling } = this.outside;
    // Where people can be knocked over, what is still falling doesn't politely push them aside.
    const falls = tumbling.active && physicsRulesOf(this.game).body === 'falls';
    return besideBoxes(x, z, r, [...pushing.obstacles(), ...pushing.leanedOn(), ...tumbling.obstacles(falls)]);
  }
  /** Winding up for a throw they stand still, and the keys that walk turn them: slowly at first, to get it just right. */
  private takeAim(dt: number, input: WorldMoveInput): WorldMoveInput {
    const { hands, pushing } = this.outside;
    pushing.aimTurn = 0;
    if (!hands.aiming && !pushing.aiming) {
      this.aimed = 0;
      return input;
    }
    this.walkWaypoints = [];
    const [x, z] = [input.moveX ?? 0, input.moveZ ?? 0];
    if (Math.hypot(x, z) < 0.05) this.aimed = 0;
    else {
      // By key they look for a spot themselves, wherever the pointer was.
      hands.aimAt(null);
      pushing.aimAt(null);
      this.aimed += dt;
      const turned = stepShortestAngleYaw(this.player.yawRad, Math.atan2(x, z), dt * (0.7 + 2.6 * Math.min(1, this.aimed / 0.7)));
      if (pushing.aiming) pushing.aimTurn = Math.abs(turned.deltaRad) > 1e-3 ? Math.sign(turned.deltaRad) * Math.min(1, 0.35 + this.aimed) : 0;
      else this.player.yawRad = turned.yawRad;
      if (this.outside.active) this.outside.yawRad = this.player.yawRad;
    }
    return { ...input, moveX: 0, moveZ: 0, sprint: false, jump: false };
  }
  private aimed = 0;
  /** A throw should come down where somebody points. */
  aimAt(ray: Ray): void {
    const { hands, pushing } = this.outside;
    const room = this.getRoomNow();
    const at = pointedAt(ray, this.aroundThings(), room ? room.mid.y : this.player.y);
    if (!at || Math.hypot(at.x - this.player.x, at.z - this.player.z) > 40) return;
    (pushing.aiming ? pushing : hands).aimAt(at);
  }
  get aiming(): boolean {
    return this.outside.hands.aiming || this.outside.pushing.aiming;
  }
  private stepBody(
    dtSeconds: number,
    given: WorldMoveInput,
    onPortal?: (portal: WorldPortal) => void,
  ): { moved: boolean; portalTriggered: WorldPortal | null } {
    const dt = clamp(dtSeconds, 0, 0.1);
    this.fx.step(dt);
    if (this.fxAt !== this.zone.zoneId) {
      this.fxAt = this.zone.zoneId;
      this.fx.clear();
    }
    const input = this.takeAim(dt, this.stepDuel(dt, given));
    if (this.portalCooldownSec > 0) this.portalCooldownSec = Math.max(0, this.portalCooldownSec - dt);
    this.residents.tick(dt, this.clock.minutesPerSecond, this.clock.running);
    this.residents.step(dt, this.outside.active, this.player, this.fallenHere());
    this.stepAnimals(dt);
    this.stepTraffic(dt);
    this.settleHeight();
    if (this.stepAct(dt)) return { moved: true, portalTriggered: null };
    this.stepAngling(dt, Math.hypot(input.moveX ?? 0, input.moveZ ?? 0) > 0.05);
    if (!this.angling && this.player.motion === 'fishing') this.player.motion = undefined;
    this.stepAtWall(dt, Math.hypot(input.moveX ?? 0, input.moveZ ?? 0) > 0.05);
    if (this.outside.tumbles.isDown(this.player.id)) return { moved: true, portalTriggered: null };
    if (this.stepFloored(dt)) return { moved: true, portalTriggered: null };
    const turning = this.stepTension(dt, Math.hypot(input.moveX ?? 0, input.moveZ ?? 0) > 0.05) || this.faceTalk(dt);

    if (this.tending && (Math.hypot(input.moveX ?? 0, input.moveZ ?? 0) > 0.05 || this.walkWaypoints.length)) this.tending.left = 0;
    // The ship came down, or left, while somebody was outside it: the lock is behind them again.
    if (this.outside.active && !this.outside.ride && this.weightless !== overNothing(this.game.world, this.outside.placeId)) {
      if (this.goInside()) return { moved: true, portalTriggered: null };
    }
    if (this.weightless) return this.stepAdrift(dt, input);
    if (this.outside.active && this.outside.ride) return this.stepVehicle(this.outside.ride, input, dt);
    if (this.outside.active && this.outside.shoving.hold) return this.stepHeave(input, dt);
    const up = this.stepClimb(dt, input) ?? this.stepLadder(dt, input) ?? this.stepLineClimb(dt, input);
    if (up) return { ...up, portalTriggered: null };
    if (this.vault) {
      const next = stepVault(this.vault, dt);
      Object.assign(this.player, {
        x: next.x,
        y: next.y,
        z: next.z,
        yawRad: this.vault.yawRad,
        floorY: this.vault.toY,
        motion: 'jumping',
        locomotion: 'idle' as const,
        vx: 0,
        vz: 0,
      });
      if (this.outside.active) Object.assign(this.outside, { x: next.x, z: next.z, yawRad: this.vault.yawRad });
      if (next.done) {
        const landY = this.vault.toY;
        this.vault = null;
        this.height.place(landY);
        this.showHeight();
      }
      return { moved: true, portalTriggered: null };
    }
    const street = this.outside.active;
    if (this.swimming && !this.height.diving && (input.rise ?? 0) < 0) this.goUnder();
    const canFlyHere = street && !this.outside.open.houseAt(this.player.x, this.player.z, this.player.y);
    if (input.jump && !input.fly && !this.height.aloft && !this.swimming) {
      const vx = Math.hypot(input.moveX ?? 0, input.moveZ ?? 0) > 0.05 ? (input.moveX ?? 0) : Math.sin(this.player.yawRad);
      const vz = Math.hypot(input.moveX ?? 0, input.moveZ ?? 0) > 0.05 ? (input.moveZ ?? 0) : Math.cos(this.player.yawRad);
      const boxes = street ? this.outside.open.near(this.player.x, this.player.z, 4).flatMap((c) => c.solids) : this.zone.colliders;
      const isBlocked = street
        ? (x: number, z: number, r: number, fy?: number) => this.outside.open.blocked(x, z, r, fy)
        : (x: number, z: number, r: number) => {
            const c = this.zone.clampPosition(x, z, r);
            return Math.hypot(c.x - x, c.z - z) > 0.08;
          };
      const gAt = street ? (x: number, z: number) => this.outside.open.groundAt(x, z) : (x: number, z: number) => this.groundAt(x, z);
      const plan = planVault(boxes, this.player.x, this.player.z, vx, vz, this.height.y, 0.34, isBlocked, gAt);
      if (plan) {
        this.player.posture = 'stand';
        this.walkWaypoints = [];
        this.vault = plan;
        return { moved: true, portalTriggered: null };
      }
    }
    if (input.jump || input.fly) {
      if (this.player.posture !== 'stand') this.player.posture = 'stand';
      else this.height.command(this.swimming ? { ...input, jump: false } : input, canFlyHere);
    }
    const { flying } = this.height;
    const before = { x: this.player.x, z: this.player.z };
    const mx = input.moveX ?? 0;
    const mz = input.moveZ ?? 0;
    const manualMag = Math.hypot(mx, mz);
    // Water drags at the legs, and out of your depth you go as fast as you can swim.
    const afloat = this.swimming;
    const wading = street && !this.height.aloft ? 1 - (0.62 * this.outside.open.sinkAt(this.player.x, this.player.z)) / AFLOAT : 1;
    const climbing = !street && this.onStairs(this.player.x, this.player.z) ? 0.66 : 1;
    const by = street ? this.byNow() : 'foot';
    const profile = this.playerProfile();
    const bodyRadius = Math.max(0.24, Math.min(0.52, profile.widthM * 0.68));
    const stride = profile.strideScale;
    const stroke = (this.swim.can.speed || 0.5) * (input.sprint ? 1.45 : 1);

    let desiredVx = 0;
    let desiredVz = 0;
    let desiredSprint = false;
    let desiredTravelYaw: number | null = null;
    let maxTurnRate = 9.5;

    if (manualMag > 0.05) {
      this.walkWaypoints = [];
      this.player.posture = 'stand';
      desiredSprint = !!input.sprint;
      const targetSpeed = this.duel?.on
        ? this.duel.set.play.footSpeed(this.duel.gap(this.player)) * this.pace
        : flying
          ? desiredSprint
            ? 13
            : 7.5
          : afloat
            ? stroke
            : (street ? (desiredSprint ? 5.2 : STREET_WALK) : desiredSprint ? 3.4 : ROOM_WALK) * this.pace * stride * climbing * wading;
      const nx = mx / manualMag;
      const nz = mz / manualMag;
      desiredVx = nx * targetSpeed;
      desiredVz = nz * targetSpeed;
      desiredTravelYaw = Math.atan2(nx, nz);
    } else if (this.walkWaypoints.length > 0) {
      const wp = this.walkWaypoints[0]!;
      const dx = wp.x - this.player.x;
      const dz = wp.z - this.player.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.12) {
        this.walkWaypoints.shift();
      } else {
        this.player.posture = 'stand';
        desiredSprint = !!input.sprint;
        const maxSpeed = flying
          ? desiredSprint
            ? 13
            : 7.5
          : afloat
            ? stroke
            : (street ? (desiredSprint ? 5.2 : STREET_WALK) : desiredSprint ? 3.2 : ROOM_WALK) * this.pace * stride * climbing * wading;
        // Slowing down for the last of it, so nobody has to turn back.
        const last = this.walkWaypoints.length === 1 ? 0.3 + dist * 4.5 : Infinity;
        const speed = Math.min(maxSpeed, last, dist / Math.max(0.016, dt));
        const nx = dx / dist;
        const nz = dz / dist;
        desiredVx = nx * speed;
        desiredVz = nz * speed;
        desiredTravelYaw = Math.atan2(nx, nz);
      }
    }

    // Nobody runs on while they look for their balance.
    const sure = 1 - 0.8 * this.outside.tumbles.unsteady(this.player.id);
    desiredVx *= sure;
    desiredVz *= sure;
    const curVx = this.player.vx ?? 0;
    const curVz = this.player.vz ?? 0;
    // In the air there is nothing to push against, so it takes longer to get going and to stop.
    // On the ground a body has weight: about a step to get up to speed, and less to stop. Following a path it keeps closer.
    const onPath = this.walkWaypoints.length > 0;
    const footing = this.getFooting();
    // Too little to push against, and too little to stop with. On a path they mind where they put their feet.
    const grip = Math.max(onPath ? 0.4 : 0.05, underfoot(this.game, this.player.id, footing));
    const hold = grip > 0.9 ? 1 : grip;
    const settle = (rate: number) => (dt > 0 ? 1 - Math.exp(-dt * rate * hold) : 1);
    const accelAlpha = settle(flying || afloat ? 3 : onPath ? 18 : street ? 8 : 11);
    const decelAlpha = settle(flying || afloat ? 2.4 : 12);
    const alpha = Math.hypot(desiredVx, desiredVz) > 0.05 ? accelAlpha : decelAlpha;
    const nextVx = curVx + (desiredVx - curVx) * alpha;
    const nextVz = curVz + (desiredVz - curVz) * alpha;

    const prevX = this.player.x;
    const prevZ = this.player.z;
    let moved = false;
    let distMoved = 0;
    const walks = manualMag > 0.05 && !flying && !afloat && !this.duel && !this.airborne ? { x: mx / manualMag, z: mz / manualMag } : null;
    const pushed = this.lean(dt, walks, grip);

    if (pushed) {
      // Along with it, and off to the side if that is where they are going.
      const [fx, fz] = [Math.sin(pushed.yawRad), Math.cos(pushed.yawRad)];
      const aside = this.outside.pushing.hold ? 0 : (nextVx * fz - nextVz * fx) * dt * 0.6;
      const [x, z] = [prevX + pushed.dx + aside * fz, prevZ + pushed.dz - aside * fx];
      const at = street ? this.outside.open.slide(prevX, prevZ, x, z, bodyRadius, this.height.y, by) : this.zone.clampPosition(x, z, bodyRadius);
      Object.assign(this.player, at);
      distMoved = Math.hypot(at.x - prevX, at.z - prevZ);
      moved = distMoved > 1e-4;
      desiredTravelYaw = pushed.yawRad;
      if (pushed.speed > 0.02) this.travelled(pushed.speed < 0.6 ? 'heave' : 'haul', dt, distMoved);
    } else if (Math.hypot(nextVx, nextVz) > 0.02) {
      let next = street
        ? this.outside.open.slide(prevX, prevZ, prevX + nextVx * dt, prevZ + nextVz * dt, bodyRadius, this.height.y, by)
        : this.zone.clampPosition(prevX + nextVx * dt, prevZ + nextVz * dt, bodyRadius);
      // Walking at the end of a banister leads round it, onto the stairs.
      if (!street && Math.abs(desiredVz) > Math.abs(desiredVx) && Math.abs(next.z - prevZ) < Math.abs(nextVz) * dt * 0.3)
        for (const f of this.zone.flights) {
          const aim = mouthOf(f);
          const on = (f.up ? -1 : 1) * desiredVz > 0;
          if (on && Math.abs(prevX - f.x) < STRIP / 2 + 0.5 && Math.abs(prevZ - aim.z) < 0.7)
            next = this.zone.clampPosition(prevX + Math.sign(f.x - prevX) * Math.min(Math.abs(f.x - prevX), ROOM_WALK * dt), prevZ);
        }
      if (walks) {
        const round = this.roundPushed(next.x, next.z, bodyRadius);
        next = street
          ? this.outside.open.slide(next.x, next.z, round.x, round.z, bodyRadius, this.height.y, by)
          : this.zone.clampPosition(round.x, round.z, bodyRadius);
      }
      distMoved = Math.hypot(next.x - prevX, next.z - prevZ);
      moved = distMoved > 1e-4;
      this.player.x = next.x;
      this.player.z = next.z;
      // On the street there's no route planner: stop rather than push against a wall.
      if (street && this.walkWaypoints.length && distMoved < Math.hypot(nextVx, nextVz) * dt * 0.2) this.walkWaypoints = [];
    }

    // Round a cow, not through it.
    const aside =
      this.height.aloft || this.height.diving
        ? null
        : (this.herd.besides(this.player.x, this.player.z) ?? (street ? this.teams.besides(this.player.x, this.player.z) : null));
    if (aside) {
      Object.assign(
        this.player,
        street
          ? this.outside.open.slide(this.player.x, this.player.z, aside.x, aside.z, bodyRadius, undefined, by)
          : this.zone.clampPosition(aside.x, aside.z, bodyRadius),
      );
      moved = true;
    }

    const actualVx = dt > 1e-4 ? (this.player.x - prevX) / dt : 0;
    const actualVz = dt > 1e-4 ? (this.player.z - prevZ) / dt : 0;
    const actualSpeed = moved ? Math.hypot(actualVx, actualVz) : 0;

    this.player.vx = actualSpeed > 0.02 ? actualVx : 0;
    this.player.vz = actualSpeed > 0.02 ? actualVz : 0;
    this.player.speedMps = actualSpeed;
    this.player.distanceDeltaM = distMoved;

    // Facing / turn smoothing (POV tracks camera yaw for strafing; 3rd-person/2.5D turns smoothly into velocity)
    let yawDelta = 0;
    if (input.strafeMode && input.facingYawRad !== undefined && Number.isFinite(input.facingYawRad)) {
      maxTurnRate = 18;
      const turned = stepShortestAngleYaw(this.player.yawRad, input.facingYawRad, maxTurnRate * dt);
      this.player.yawRad = turned.yawRad;
      yawDelta = turned.deltaRad;
    } else if (desiredTravelYaw !== null && (moved || manualMag > 0.05)) {
      // Quick to set off round, and easing in at the end of it.
      const off = Math.abs(stepShortestAngleYaw(this.player.yawRad, desiredTravelYaw, Math.PI).deltaRad);
      const turned = stepShortestAngleYaw(this.player.yawRad, desiredTravelYaw, clamp(off * 9, 1.5, maxTurnRate + 1.5) * dt);
      this.player.yawRad = turned.yawRad;
      yawDelta = turned.deltaRad;
    }
    this.player.angularVelRadPerSec = dt > 1e-4 ? yawDelta / dt : 0;

    if (!this.duel && footing.on && this.balance.step(grip, actualSpeed, distMoved)) {
      this.goDown({ on: footing.on }, actualVx * 0.8, actualVz * 0.8);
      return { moved: true, portalTriggered: null };
    }
    if (footing.puddle && moved) this.stepPuddle(dt, distMoved, actualSpeed, 0.5);

    // Decompose world velocity into character-local forward & lateral strafe speeds
    const sinY = Math.sin(this.player.yawRad);
    const cosY = Math.cos(this.player.yawRad);
    this.player.forwardSpeedMps = actualVx * sinY + actualVz * cosY;
    this.player.strafeSpeedMps = -(actualVx * cosY - actualVz * sinY);

    // Sliding is not walking.
    const gliding = hold < 0.6 && Math.hypot(desiredVx, desiredVz) < 0.05;
    if (gliding || (!moved && manualMag <= 0.05 && this.walkWaypoints.length === 0)) {
      this.player.locomotion = 'idle';
    } else if (!moved) {
      this.player.locomotion = 'idle';
    } else {
      this.player.locomotion = (desiredSprint && actualSpeed > 1.2) || actualSpeed > 2.7 ? 'run' : 'walk';
    }

    const lifted = this.stepHeight(dt, input, distMoved);
    const landedFromTree = this.tumbling && !this.height.aloft;
    const hardDrop = street ? this.height.takeFall() : null;
    if (hardDrop !== null && !landedFromTree && !this.tumbling && !this.swimming) {
      this.pendingFall = hardDrop;
      this.layFlat(1.8, 0, 0, this.crumples());
    }
    if (landedFromTree) {
      this.tumbling = false;
      if (!this.swimming) {
        this.layFlat(2.4, 0, 0, this.crumples());
      }
    }
    // Auto-open exterior house doors as the player walks up, auto-close once clear, and load/unload interiors in `medium` mode.
    if (street && !this.outside.ride) {
      for (const d of this.outside.open.houseDoorsNear(this.player.x, this.player.z, 5.5)) {
        const dist = Math.hypot(d.x - this.player.x, d.z - this.player.z);
        if (dist <= 1.6 && !this.outside.open.isDoorClosed(d.key) && !this.outside.open.isDoorOpen(d.key)) {
          this.outside.open.setDoorOpen(d.key, true);
        } else if (dist > 3.6 && this.outside.open.isDoorOpen(d.key)) {
          this.outside.open.setDoorOpen(d.key, false);
        }
      }
      const inRoom = this.outside.open.houseAt(this.player.x, this.player.z, this.player.y);
      if (this.outside.open.setInsideHouse(inRoom?.houseId ?? null)) this.things = null;
      // Check physical doorway clearance & ducking around nearby modular building doors.
      let duckingNow = false;
      for (const ch of this.outside.open.near(this.player.x, this.player.z, 2)) {
        for (const d of ch.doors) {
          if (Math.hypot(d.x - this.player.x, d.z - this.player.z) > 0.95) continue;
          const bObj = d.placeId ? this.outside.open.buildingOf(d.placeId) : null;
          const doorOp = bObj?.blueprint?.doors[0];
          if (!doorOp) continue;
          const clearance = doorClearanceFor({ w: doorOp.w, h: doorOp.h }, profile);
          if (clearance === 'duck') {
            duckingNow = true;
            break;
          }
          if (clearance === 'blocked' && Math.hypot(d.x - this.player.x, d.z - this.player.z) < 0.72 && !inRoom) {
            this.height.notice = 'This doorway is too small to pass through.';
          }
        }
        if (duckingNow) break;
      }
      this.player.ducking = duckingNow || undefined;
      // Seamless open-world indoor sync: walking through a named building doorway updates game location & room without teleporting.
      if (inRoom?.placeId && this.game.world.places[inRoom.placeId]) {
        const pDef = this.game.world.places[inRoom.placeId]!;
        if (this.game.player.location !== inRoom.placeId) {
          this.game.emit('move', { who: this.game.player.id, to: inRoom.placeId });
          this.outside.placeId = inRoom.placeId;
        }
        const matchRoom = roomsOfPlace(pDef).find(
          (r) => r.id === inRoom.roomId || r.kind === inRoom.kind || r.name.toLowerCase() === inRoom.roomName.toLowerCase(),
        );
        if (matchRoom && currentRoomOf(this.game, pDef.id)?.id !== matchRoom.id) {
          enterRoom(this.game, pDef.id, matchRoom.id);
        }
      }
    }
    if (this.height.aloft || this.swimming) this.player.locomotion = 'idle';
    if (street) {
      Object.assign(this.outside, { x: this.player.x, z: this.player.z, yawRad: this.player.yawRad });
      if (moved && !flying && !this.swimming) this.travelled('walk', dt, distMoved);
      this.stepSwim(dt, distMoved, { x: desiredVx, z: desiredVz });
      this.player.pitchRad = undefined;
      if (this.height.diving) {
        const [along, up] = [distMoved / Math.max(dt, 1e-4), this.height.rising];
        const going = Math.hypot(along, up) > 0.25;
        this.player.motion = going ? 'diving' : 'hovering';
        if (going) this.player.pitchRad = Math.atan2(-up, Math.max(along, 0.35));
      } else if (this.swimming) this.player.motion = distMoved > 0.2 * dt ? 'swimming' : 'treading';
      else if (isSwimming(this.player)) this.player.motion = undefined;
      this.stepRipples(dt, distMoved);
    } else if (moved) this.noteInside();
    this.stepDrips(dt);

    // Street doors wait for the player to choose to go in; indoors, walking into a doorway uses it.
    let portalTriggered: WorldPortal | null = null;
    if (!this.walkWaypoints.length) this.toStairs = false;
    const flight = street ? undefined : this.flightDue();
    if (flight) {
      portalTriggered = this.zone.portals.find((p) => p.id === flight.portalId) ?? null;
      if (portalTriggered) onPortal?.(portalTriggered);
    } else if (!street && this.portalCooldownSec <= 0 && moved) {
      for (const portal of this.zone.portals) {
        // On the way to some stairs, other doorways are only passed.
        if (portal.kind === 'stairs' || this.toStairs) continue;
        const gap = Math.hypot(this.player.x - portal.x, this.player.z - portal.z);
        // Walking out of a doorway you're standing in isn't going through it.
        if (gap <= portal.radiusM && gap < Math.hypot(before.x - portal.x, before.z - portal.z)) {
          portalTriggered = portal;
          this.portalCooldownSec = 1.25;
          onPortal?.(portal);
          break;
        }
      }
    }

    return { moved: moved || turning || lifted || !!this.duel, portalTriggered };
  }

  private readonly drips = { wet: 0, asked: 1, due: 0 };
  /** Water running off whoever is wet through, a drop at a time. */
  private stepDrips(dt: number): void {
    const { drips, player } = this;
    if ((drips.asked += dt) >= 1) {
      drips.asked = 0;
      drips.wet = wetnessOf(this.game, player.id);
    }
    if (drips.wet < 0.55 || player.water !== undefined || this.outside.ride || (drips.due -= dt) > 0) return;
    drips.due = 0.25 + (1 - drips.wet) * 1.4 + Math.random() * 0.3;
    const [round, out] = [Math.random() * Math.PI * 2, 0.12 + Math.random() * 0.1];
    this.fx.add(
      'drip',
      { x: player.x + Math.cos(round) * out, y: 0.3 + Math.random() * 0.6, z: player.z + Math.sin(round) * out },
      undefined,
      '#cfe6f2',
    );
  }

  private rippled = 0;
  /** Rings on the water round whoever moves through it. */
  private stepRipples(dt: number, distance: number): void {
    const { player } = this;
    const wet = player.water !== undefined || !!this.outside.ride?.spec.by;
    if (!wet) return void (this.rippled = 0);
    this.rippled += dt * 0.35 + (this.height.diving ? 0 : distance);
    if (this.rippled < 0.75) return;
    this.rippled = 0;
    if (this.height.diving) {
      const [sin, cos] = [Math.sin(player.yawRad), Math.cos(player.yawRad)];
      const ahead = player.motion === 'diving' ? 0.75 : 0.12;
      const mouth = { x: player.x + sin * ahead, y: player.y - this.groundAt(player.x, player.z) + 1.15, z: player.z + cos * ahead };
      this.fx.add('bubbles', mouth, { ...mouth, y: 0 }, undefined, this.swim.dive.breath?.id === 'gills' ? 0.5 : 1.2);
      return;
    }
    this.fx.add('ripple', { x: player.x, y: 0.02, z: player.z }, undefined, '#eaf6fb', this.outside.ride ? 1.7 : 1);
  }

  private onStairs(x: number, z: number): boolean {
    return this.zone.flights.some((f) => progress(f, x, z) !== null);
  }
  /** The flight the player is far enough along to belong to the next storey. The two sides overlap, so nobody flickers between them. */
  private flightDue(): Flight | undefined {
    const { x, z } = this.player;
    return this.zone.flights.find((f) => {
      const t = progress(f, x, z);
      return t !== null && (f.up ? t > 0.54 : t < 0.46);
    });
  }

  /** Whether these stairs are being walked, far enough to change storey. */
  isClimbing(portal: { id?: string }): boolean {
    const due = this.flightDue();
    return !!due && due.portalId === portal.id;
  }

  /** Walk a flight from wherever you are in the room. */
  takeStairs(portal: { id?: string }): void {
    const f = this.outside.active ? undefined : this.zone.flights.find((q) => q.portalId === portal.id);
    if (!f) return;
    if (!f.ramp && !canClimbNarrowAccess(this.playerProfile())) {
      this.height.notice = 'These narrow stairs require a ramp for your body.';
      return;
    }
    this.toStairs = true;
    this.player.posture = 'stand';
    const on = progress(f, this.player.x, this.player.z) !== null;
    this.walkWaypoints = [...(on ? [] : [...this.pathBetween(this.player, approachOf(f)), mouthOf(f)]), along(f, f.up ? 1 : 0)];
  }

  /** Change storey halfway along a flight: the same step, the same stride, in the room at its other end. */
  climb(): boolean {
    const flight = this.outside.active ? undefined : this.flightDue();
    if (!flight) return false;
    if (!flight.ramp && !canClimbNarrowAccess(this.playerProfile())) {
      this.height.notice = 'These narrow stairs require a ramp for your body.';
      return false;
    }
    const { player, height } = this;
    const from = this.zone.room.id;
    const { x, z, yawRad, vx, vz, speedMps, locomotion, distanceDeltaM } = player;
    const t = progress(flight, x, z)!;
    const above = height.y - this.groundAt(x, z);
    const by = this.walkWaypoints.length > 0;
    if (!enterRoom(this.game, this.game.player.location, flight.to)) return false;
    this.syncFromGame(true);
    const there = this.zone.flights.find((f) => f.to === from);
    if (!there) return true;
    const at = along(there, t);
    Object.assign(player, { x: at.x + (x - flight.x), z: at.z, yawRad, vx, vz, speedMps, locomotion, distanceDeltaM, posture: 'stand' as const });
    if (height.aloft) height.y = this.groundAt(player.x, player.z) + above;
    else height.place(this.groundAt(player.x, player.z));
    this.showHeight();
    // Nobody stops halfway unless they mean to.
    if (by) {
      const off = mouthOf(there);
      const out = approachOf(there);
      this.walkWaypoints = [off, this.zone.clampPosition(out.x, out.z)];
    }
    this.noteInside();
    this.climbed = { count: this.climbed.count + 1, shift: shiftBetween(flight, there) };
    return true;
  }
  private toStairs = false;
  /** Counts the times a storey was changed on foot, and where the last one lies from the one before, so that a view can carry on instead of starting afresh. */
  climbed = { count: 0, shift: { x: 0, y: 0, z: 0 } };

  private others: { key: string; list: Beyond[] } = { key: '', list: [] };
  /** The rooms at the other end of the stairs in this one, and where they lie from here. */
  getBeyond(): readonly Beyond[] {
    if (this.outside.active || !this.zone.flights.length) return [];
    const place = this.game.world.places[this.game.player.location];
    const furniture = place ? roomFurniture(this.game, place.id) : [];
    const key = `${this.zoneKey}|${furniture.map((f) => `${stampOf(f)}${f.roomId}`).join()}|${place ? layoutStamp(this.game.world, place.id) : ''}`;
    if (key !== this.others.key) {
      const fp = floorplanOfPlace(place);
      const list = this.zone.flights.flatMap((flight) => {
        const room = fp?.rooms.find((r) => r.room.id === flight.to);
        if (!place || !room) return [];
        const owned = furniture.filter((f) => f.roomId === flight.to);
        const trad = resolveBuildingTradition(this.game, place.id);
        const arch = isStandardTradition(trad) ? undefined : architectureForTradition(trad);
        const tradFits = isStandardTradition(trad) ? undefined : { acceptedFits: trad.acceptedFits, inclusive: trad.inclusive };
        const zone = buildInteriorZone(
          place,
          room.room,
          room,
          owned,
          roomKitOf(this.game.world, place)?.id,
          bannersIn(this.game, place, room.room),
          shopFullnessOf(this.game.world, place.id),
          arch,
          tradFits,
          furnitureBookOf(this.game.content),
          belongingsOf(this.game, place.id, roomKitOf(this.game.world, place)?.id),
        );
        const back = zone.flights.find((f) => f.to === this.zone.room.id);
        return back ? [{ zone, flight, back, at: shiftBetween(flight, back) }] : [];
      });
      this.others = { key, list };
    }
    return this.others.list;
  }

  /** The people in one of those rooms, placed as seen from this one. */
  getPeopleBeyond({ zone, at }: Beyond): WorldActorState[] {
    return this.residents
      .elsewhere(this.game.player.location, zone)
      .map((n) => ({ ...n, x: n.x + at.x, y: at.y + floorIn(zone.flights, n.x, n.z), z: n.z + at.z }));
  }

  /** Turn toward whoever you're talking with, once you've walked up. True while turning. */
  private faceTalk(dt: number): boolean {
    const other = this.walkWaypoints.length || this.player.posture !== 'stand' ? null : this.getTalkPartner();
    if (!other) return false;
    const turned = stepShortestAngleYaw(this.player.yawRad, Math.atan2(other.x - this.player.x, other.z - this.player.z), dt * 7);
    this.player.yawRad = turned.yawRad;
    return Math.abs(turned.deltaRad) > 1e-3;
  }

  /** Where a ride gets to: stopped by what is in its way, or in that of the horses before it. */
  private withTeam(ride: Riding, x: number, z: number): { x: number; z: number } {
    const { open } = this.outside;
    const { state, spec } = ride;
    const team = teamOf(spec);
    const slide = () => open.slide(state.x, state.z, x, z, spec.radius, undefined, spec.by);
    // Other vehicles don't stop it like a wall does: what it runs into, it pushes.
    if (shoves(spec)) return open.besidesWheels(slide);
    const to = slide();
    if (!team) return to;
    const far = teamReach(team);
    const [dx, dz] = [Math.sin(state.yawRad) * far, Math.cos(state.yawRad) * far];
    // Already in the bushes: any way out of there will do.
    if (open.blocked(state.x + dx, state.z + dz, NOSE)) return to;
    const nose = open.slide(state.x + dx, state.z + dz, to.x + dx, to.z + dz, NOSE);
    const both = open.slide(state.x, state.z, nose.x - dx, nose.z - dz, spec.radius, undefined, spec.by);
    // Going round something itself mustn't put the horses into something else.
    return open.blocked(both.x + dx, both.z + dz, NOSE) ? { x: state.x, z: state.z } : both;
  }

  /** What they can push and pull with just now, and the energy they have left for it. */
  private might = { push: 0, pull: 0, lift: 0, helps: 0, gravity: 1, left: 0, age: Infinity };
  private gather(): void {
    const { game } = this;
    const who = game.player.id;
    const spent = (this.legSoFar('heave').min * LABOUR.heave + this.legSoFar('haul').min * LABOUR.haul) / 60;
    this.might = {
      push: forceOf(game, who),
      pull: forceOf(game, who, 'pull'),
      lift: forceOf(game, who, 'lift'),
      helps: HUMAN_PUSH_N * 0.6 * physicsRulesOf(game).strength,
      gravity: gravityAt(game),
      left: game.stat(who, 'need.energy') - spent,
      age: 0,
    };
  }
  /** Hands on a cart or a car: it goes where they push or pull it, and they go along. */
  private stepHeave(input: WorldMoveInput, dt: number): { moved: boolean; portalTriggered: null } {
    const [x, z] = [input.moveX ?? 0, input.moveZ ?? 0];
    const mag = Math.max(1, Math.hypot(x, z));
    const { shoving } = this.outside;
    // They get tired of it, so how strong they are is asked again now and then.
    if ((this.might.age += dt) > 1) this.gather();
    const strain = shoving.strain(this.might);
    const spent = this.might.left < 2 || strain * 1.1 >= 1;
    if (spent) this.height.notice = 'You haven’t the strength left. You let go.';
    const at = this.player.posture === 'stand' && !this.airborne && !spent ? shoving.heave(dt, x / mag, z / mag, this.might) : null;
    if (at?.moved) this.travelled(strain > 0.4 ? 'heave' : 'haul', dt, at.speed * dt);
    if (!at) {
      shoving.letGo();
      return { moved: false, portalTriggered: null };
    }
    const far = Math.hypot(at.x - this.player.x, at.z - this.player.z);
    // Stepping up to it takes a moment.
    const near = Math.min(1, (2.2 * dt) / Math.max(far, 1e-6));
    const [px, pz] = far > 0.12 ? [this.player.x + (at.x - this.player.x) * near, this.player.z + (at.z - this.player.z) * near] : [at.x, at.z];
    const speed = far > 0.12 ? 1.2 : at.speed;
    this.walkWaypoints = [];
    Object.assign(this.player, {
      x: px,
      z: pz,
      y: this.groundAt(px, pz),
      yawRad: stepShortestAngleYaw(this.player.yawRad, at.yawRad, dt * 8).yawRad,
      locomotion: speed > 0.05 ? ('walk' as const) : ('idle' as const),
      vx: 0,
      vz: 0,
      speedMps: speed,
      forwardSpeedMps: speed,
      strafeSpeedMps: 0,
      distanceDeltaM: speed * dt,
      angularVelRadPerSec: 0,
    });
    Object.assign(this.outside, { x: px, z: pz, yawRad: this.player.yawRad });
    return { moved: at.moved || far > 0.12, portalTriggered: null };
  }
  getShoving(): Shoving {
    return this.outside.shoving;
  }
  getTumbling(): ThingPhysics {
    return this.outside.tumbling;
  }
  getPushing(): RoomPushing {
    return this.outside.pushing;
  }
  /** Take hold of what stands in front of them. */
  takeHold(): boolean {
    const { shoving } = this.outside;
    const it = shoving.inReach(this.player.x, this.player.z);
    this.gather();
    return !!it && canShift(this.might.push, it.need) && shoving.take(it.id, it.end, this.player);
  }
  hitchUp(): boolean {
    const { shoving, ride } = this.outside;
    const it = ride && shoving.toHitch(ride.spec, ride.state);
    return !!it && !!ride && shoving.hitch(ride.spec, ride.state, it.id, it.end);
  }

  private stepVehicle(ride: Riding, input: WorldMoveInput, dt: number): { moved: boolean; portalTriggered: null } {
    if (ride.aboard) return this.stepAboard(ride, ride.aboard, input, dt);
    let throttle = input.throttle ?? 0;
    let steer = input.steer ?? 0;
    const mag = Math.hypot(input.moveX ?? 0, input.moveZ ?? 0);
    if (input.throttle === undefined && mag > 0.05) {
      // Fixed cameras: push the way you want to go and the vehicle turns that way.
      const { deltaRad } = stepShortestAngleYaw(ride.state.yawRad, Math.atan2(input.moveX!, input.moveZ!), Math.PI);
      steer = clamp(-deltaRad * 2.2, -1, 1);
      // Where nothing slows them down, a push has to wait until it is the right way.
      throttle = Math.min(1, mag) * (Math.abs(deltaRad) > 1 ? (this.space ? 0 : 0.5) : 1);
    }
    const from = ride.state;
    const footing = this.getFooting();
    const next = ride.spec.air
      ? this.stepAircraft(
          ride,
          { throttle, steer, rise: input.rise ?? 0, hurry: !!input.sprint, manned: true, still: !!input.sprint || !!input.steady },
          dt,
        )
      : stepRide(
          from,
          this.outside.shoving.tow ? { ...ride.spec, loadDrag: this.outside.shoving.drag(ride.spec) } : ride.spec,
          throttle,
          steer,
          dt,
          (x, z) => this.withTeam(ride, x, z),
          !!input.sprint,
          footing.grip,
        );
    const { shoving } = this.outside;
    if (shoves(ride.spec)) {
      Object.assign(next, shoving.meet(ride.spec, from, next));
      this.processVehicleBumps();
    }
    // With something behind it goes only where that can come along.
    if (shoving.tow && !shoving.follow(ride.spec, next)) {
      // Turned as far as the bar lets it, it still goes straight on.
      const { yawRad } = from;
      const on = {
        ...next,
        x: from.x + Math.sin(yawRad) * next.speed * dt,
        z: from.z + Math.cos(yawRad) * next.speed * dt,
        yawRad,
        slide: undefined,
      };
      const { open } = this.outside;
      const free = !open.besidesWheels(() => open.blocked(on.x, on.z, ride.spec.radius));
      Object.assign(next, free && shoving.follow(ride.spec, on) ? on : { x: from.x, z: from.z, yawRad, speed: 0, slide: undefined });
    }
    // Nor do they turn through a wall.
    const team = teamOf(ride.spec);
    if (team && next.yawRad !== from.yawRad) {
      const nose = (s: RideState) =>
        this.outside.open.blocked(s.x + Math.sin(s.yawRad) * teamReach(team), s.z + Math.cos(s.yawRad) * teamReach(team), NOSE);
      if (nose(next) && !nose(from)) next.yawRad = from.yawRad;
    }
    ride.state = next;
    const dist = Math.hypot(next.x - from.x, next.z - from.z);
    Object.assign(this.player, {
      x: next.x,
      z: next.z,
      yawRad: next.yawRad,
      y: this.groundAt(next.x, next.z) + (ride.spec.seatY ?? 0),
      locomotion: 'idle' as const,
      motion: ride.spec.motion,
      floorY: ride.spec.motion ? this.groundAt(next.x, next.z) : undefined,
      water: undefined,
      vx: 0,
      vz: 0,
      speedMps: 0,
      forwardSpeedMps: 0,
      strafeSpeedMps: 0,
      distanceDeltaM: 0,
      angularVelRadPerSec: 0,
    });
    if (ride.spec.deck) this.standAboard();
    if (ride.spec.deck?.afoot) {
      // Between the handles, walking.
      const walks = Math.abs(next.speed) > 0.05;
      Object.assign(this.player, {
        locomotion: walks ? ('walk' as const) : ('idle' as const),
        speedMps: Math.abs(next.speed),
        forwardSpeedMps: next.speed,
        distanceDeltaM: dist,
      });
    }
    Object.assign(this.outside, { x: next.x, z: next.z, yawRad: next.yawRad });
    // Rentals charge for standing still as well.
    // On a course the fuel is what it costs.
    if (this.space?.until === undefined && (ride.spec.by !== 'boat' || dist > 0.05 * dt || ride.spec.mode.startsWith('hired')))
      this.travelled(ride.spec.mode, dt, dist);
    if (ride.spec.by === 'boat') this.stepRipples(dt, dist);
    if (footing.puddle && dist) this.stepPuddle(dt, dist, Math.abs(next.speed), ride.spec.w);
    const slide = next.slide ?? 0;
    if (footing.on && tips(ride.spec) && Math.abs(slide) > TIPPED && Math.abs(next.speed) > 2) {
      const [sin, cos] = [Math.sin(next.yawRad), Math.cos(next.yawRad)];
      if (this.dismount())
        this.goDown({ on: footing.on, riding: true }, (sin * next.speed + cos * slide) * 0.6, (cos * next.speed - sin * slide) * 0.6);
    }
    return { moved: dist > 1e-4 || next.yawRad !== from.yawRad || next.y !== from.y || next.spin !== from.spin, portalTriggered: null };
  }
}
