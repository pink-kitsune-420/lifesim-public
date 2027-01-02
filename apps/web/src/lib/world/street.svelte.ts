import type { Game } from '@lifesim/engine';
import { owns } from '@lifesim/engine';
import {
  cutTrees,
  toolFor,
  climbed,
  fellFrom,
  fellFromBuilding,
  isGasShutOff,
  lateralBackedAt,
  poleHazard,
  sewerId,
  shutOffGas,
  toggleStopcock,
  ANIMAL_ACTIONS,
  applyStructureDamage,
  animalCondition,
  animalFeeling,
  animalNeeds,
  animalsOf,
  bondOf,
  brawlOf,
  callRepairService,
  currentRoomOf,
  discoverPlace,
  digTerrainAt,
  enterRoom,
  externalInteractablesOf,
  fillTerrainAt,
  furnitureInPlace,
  flightOf,
  gradeTerrainAt,
  jumpOf,
  legsLeft,
  paveTerrainAt,
  putOnSurface,
  repairStructure,
  residentDoing,
  roomsOfPlace,
  shoreTerrainAt,
  type DamageTargetKind,
  STREET,
  stopResident,
  takeBoat,
  takeCargoVehicle,
  takeMount,
  takeRover,
  takeVehicle,
  thingsToPutOn,
  vehiclesOf,
  wreckSays,
  type PutChoice,
  type Surface,
  focusOf,
  magicThemeOf,
  spellHere,
  spellsOf,
  deadly,
  doomed,
  inDanger,
  standoffOf,
  tenseHere,
  type Tense,
  waterId,
  TANK,
  whyNoWayOut,
  drip,
  slipped,
  knocked,
  shatterThing,
  markSpilled,
  splashOn,
  bringBack,
  dronesWith,
  isStormy,
  letGo,
  sendDrone,
  stowDrone,
  takeHold,
  takePhoto,
  comeDown,
  goAlong,
  leaveForSpace,
  leftBehind,
  landToken,
} from '@lifesim/bundled';
import type { Ray } from './room-arrange';
import { AnglingState } from './angling.svelte';
import { WallState } from './wall-drawing.svelte';
import { heldNow, type HeldNow } from './held-here';
import { CLIMB, galeTrees, treeCare } from './cut-trees';
import { BUILD_HAND, cargoCare, DRAW, houseCare, landAhead, workMotion } from './house-site';
import { HouseBuildState } from './house-build.svelte';
import { arranger } from './room-arrange.svelte';
import { bedCare, bedWants, groundCare, savedBed } from './growing';
import { shortActorLabel } from '../../components/world/world-stage-state';
import { Trail } from './leave-marks';
import { session } from '../session.svelte';
import { ui } from '../ui.svelte';
import { perfProfiler } from '../perf-profiler';
import { caveBehind, describeDoor, interactablesNear, type Interactable, ALL_BEDS } from './interactables';
import { CARGO_PREFIX, mountSpec, PUBLIC_BOAT, rideBlocked, rideSpecOf, ROVER_PREFIX, type LooseThing } from './street-things';
import { AirKeys } from './air-keys';
import { pilotOf } from './company';
import type { FxKind } from './fight-fx';
import { FightState } from './fight.svelte';
import type { HoldNow } from './room-pushing';
import { HandsState } from './hands.svelte';
import { reachTo } from './surfaces';
import { availableRides, tripOptions, type RideSpec, type TripOption } from './vehicles';
import { gameMinutesPerRealSecond } from './world-clock';
import type { OpenWorld } from './open-world';
import { recordWorldPosition, settlePushing, type WorldController } from './world-controller';
import type { WorldPortal } from './world-interfaces';

export interface RideChoice {
  spec: RideSpec;
  reason: string | null;
  /** Where your own one stands; without it, it's a rental or one you carry. */
  thing?: LooseThing;
  /** Your own one's id. */
  uid?: string;
}

export interface NearbyPlaceChip {
  placeId: string;
  label: string;
  distM: number;
  x: number;
  z: number;
  isHome: boolean;
}

export interface NearbyPersonChip {
  id: string;
  label: string;
  distM: number;
  x: number;
  z: number;
}

/** One thing to do with the animal you're with. */
export interface CareChoice {
  key: string;
  label: string;
  reason: string | null;
}
export interface Care {
  id: string;
  name: string;
  feeling: string;
  needs: { label: string; value: number }[];
  bond?: number;
  choices: CareChoice[];
  /** Said when there is nothing to choose. */
  none?: string;
}

/** How far away your own vehicle can be and still be offered. */
const FETCH_M = 6;
/** The pointer has to move this far before a throw goes by it. */
const AIMS_PX = 14;
/** Standing on open-air ground this long means you're visiting, not passing. */
const SETTLE_MS = 1500;
/** How long it takes to square up to someone. */
export const HOLD_MS = 900;
/** Metres away from someone you squared up to that count as leaving it. */
const WALKED_OFF = 4.5;

export interface SpellChoices {
  /** Who or what teaches them; null for casting. */
  teacher: string | null;
  title: string;
  note: string;
  choices: { key: string; label: string; note: string; reason: string | null; tint?: string; look?: string; on?: string }[];
}

/**
 * What the player can do from here, for whichever stage is on screen. Every view shares this, so leaving a
 * building, entering a venue or picking something up means the same thing in each of them.
 */
/** What a photo from there is of. */
function whatIsBelow(open: OpenWorld, at: { x: number; z: number }): string {
  const area = open.areaAt(at.x, at.z);
  if (area) return area;
  const [door] = open.doorsNear(at.x, at.z, 35).sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
  return door?.label ?? 'the rooftops';
}

/** The same table top, after the room was drawn again and with it pushed a little. */
function sameTop(all: readonly Surface[], top: Surface): Surface | undefined {
  if (all.includes(top)) return top;
  const far = (s: Surface) => Math.hypot(s.x - top.x, s.z - top.z) + Math.abs(s.y - top.y);
  return all.filter((s) => s.label === top.label && far(s) < 1).sort((a, b) => far(a) - far(b))[0];
}

export class StreetState {
  outside = $state(false);
  /** True when standing inside a cohesive open-world modular building. */
  insideBuilding = $state(false);
  /** True when standing outdoors in open street outside any building's interior footprint. */
  get inOpenStreet(): boolean {
    return this.outside && !this.insideBuilding;
  }
  /** Walk/reposition smoothly into another room of the player's current building. */
  goToBuildingRoom(roomId: string): boolean {
    const ctrl = this.ctrl;
    const game = session.game;
    if (!ctrl || !game) return false;
    const placeId = this.insidePlaceId ?? game.player.location;
    let ok = false;
    session.mutate((g) => {
      ok = ctrl.walkIntoBuildingRoom(placeId, roomId);
      if (ok) recordWorldPosition(g);
    });
    return ok;
  }
  /** Display name and rooms of the modular building the player is currently standing inside. */
  insidePlaceName = $state<string | null>(null);
  insidePlaceId = $state<string | null>(null);
  insideRoomId = $state<string | null>(null);
  insideRooms = $state.raw<readonly { id: string; name: string }[]>([]);
  private insideRoomsKey = '';
  private insideRoomsSource: unknown = null;
  private casterVer = -1;
  /** Out in the country: what this part is called. */
  area = $state<string | null>(null);
  /** Everything in reach, most relevant first. */
  reach = $state.raw<Interactable[]>([]);
  nearbyPlaces = $state.raw<readonly NearbyPlaceChip[]>([]);
  nearbyPeople = $state.raw<readonly NearbyPersonChip[]>([]);
  private nearbyPlacesKey = '';
  private nearbyPeopleKey = '';
  rides = $state.raw<RideChoice[]>([]);
  riding = $state<string | null>(null);
  /** What they ride is a boat. */
  afloat = $state(false);
  /** Up and about on the deck of it, and whether it is sailing on by itself. */
  aboard = $state(false);
  /** It is one to sit in, not to walk about on. */
  seated = $state(false);
  cruising = $state(false);
  /** On the deck of somebody else's. */
  guest = $state(false);
  /** What they ride leaves the ground: which kind, and how high it is right now (null: it stands on the ground). */
  craft = $state<'helicopter' | 'plane' | 'skiff' | null>(null);
  /** Out in open space in it, and whether it is flying itself somewhere. */
  space = $state<'near' | 'course' | null>(null);
  altitude = $state<number | null>(null);
  speedKmh = $state(0);
  busy = $state(false);
  notice = $state<string | null>(null);
  /** The table or counter something is being put on, and what could go there. */
  putting = $state.raw<{ surface: Surface; choices: PutChoice[] } | null>(null);

  /** The animal being looked after, and what can be done for it. */
  caring = $state.raw<Care | null>(null);
  /** Spells to choose from: to learn here, or to cast. */
  magic = $state.raw<SpellChoices | null>(null);
  /** They know a spell or two. */
  caster = $state(false);
  private caredFor = -1;

  /** Whether they can jump and fly right now, or why not; no `fly` for those who never can. */
  air = $state.raw<{ jump: string | null; fly: { label: string; reason: string | null } | null }>({ jump: null, fly: null });
  flying = $state(false);
  swimming = $state(false);
  /** Under the water: how deep, and how much of a breath is left (null: they need none). */
  under = $state.raw<{ metres: number; breath: number | null } | null>(null);
  diving = $state(false);
  /** Out in open space: how far from the lock, the air left as a share of a tank (null: needs none), and whether on the line. */
  adrift = $state.raw<{ metres: number; air: number | null; line: boolean } | null>(null);
  /** Metres above the ground, in the air. */
  heightM = $state(0);
  /** How far up a tree they are; null on the ground. */
  treeM = $state<number | null>(null);
  /** What they have sent out: how far off it is, what is left in it, and whether it goes up and down. */
  drone = $state.raw<{ label: string; metres: number; charge: number; flies: boolean; homing: boolean } | null>(null);
  /** Those they have with them to send out. */
  drones = $state.raw<{ id: string; label: string; reason: string | null }[]>([]);
  private dronesFor = '';
  readonly airKeys = new AirKeys();
  readonly fight: FightState;

  /** Something to decide right now: squared up to someone, a fight in front of you, the law. */
  tense = $state.raw<Tense | null>(null);
  /** What holds you, and how long still. */
  held = $state.raw<HeldNow | null>(null);
  private nearBench = true;
  /** How tall its strip is, with what is in reach under it. */
  heldHeight = $state(0);
  /** How tall its panel is on the screen, in pixels. */
  tenseHeight = $state(90);
  private tenseFor = -1;
  private keptAt = -Infinity;
  /** Who is being squared up to, and how far along it is, 0 to 1. */
  squaring = $state.raw<{ id: string; k: number } | null>(null);
  private squaringFrom = 0;

  readonly door = $derived(this.reach.find((i) => i.kind === 'door') ?? null);
  readonly station = $derived(this.reach.find((i) => i.kind === 'station')?.station ?? null);

  private ctrl: WorldController | null = null;
  private reachKey = '';
  private checkedAt = 0;
  private checkedFor = '';
  private ridesFor = '';
  private airFor = -1;
  private magicFor = -1;
  private wanted: { id: string; use: (i: Interactable) => void } | null = null;
  private ground: { placeId: string; since: number; done: boolean } | null = null;

  /** `everything`: offer all that's in the room, for views where you choose instead of walking. */
  constructor(private readonly everything = false) {
    this.fight = new FightState(!everything);
  }

  /** Call once per frame after the controller has stepped. */
  update(ctrl: WorldController): void {
    this.ctrl = ctrl;
    const game = session.game;
    if (!game) return;
    const { dayLengthMinutes, paused, rateMultiplier } = session.clockConfig;
    const running = session.isLiveClockActive() && !paused && rateMultiplier > 0;
    ctrl.setClock(gameMinutesPerRealSecond(dayLengthMinutes, running ? rateMultiplier : 1), running);

    // Walked away from the table.
    if (this.putting) {
      const surface = sameTop(ctrl.getSurfaces(), this.putting.surface);
      if (!surface || (!this.everything && reachTo(surface, ctrl.getPlayer().x, ctrl.getPlayer().z) > 1.3)) this.putting = null;
      else if (surface !== this.putting.surface) this.putting = { ...this.putting, surface };
    }
    if (this.caring && this.caredFor !== session.version) this.care(this.caring.id);
    if (this.outside !== ctrl.isOutside) this.outside = ctrl.isOutside;
    const mePos = ctrl.getPlayer();
    const bAt = ctrl.isOutside ? ctrl.getOpenWorld().buildingAt(mePos.x, mePos.z, mePos.y) : null;
    const inBldg = !!bAt;
    if (this.insideBuilding !== inBldg) this.insideBuilding = inBldg;
    if (bAt) {
      const bPlaceId = bAt.room.placeId ?? null;
      const bPlace = bPlaceId ? game.world.places[bPlaceId] : undefined;
      const bName = bPlace?.name ?? bAt.obj?.label ?? (bAt.obj?.blueprint?.category === 'infill' ? 'Apartment' : 'Building');
      if (this.insidePlaceId !== bPlaceId) this.insidePlaceId = bPlaceId;
      if (this.insidePlaceName !== bName) this.insidePlaceName = bName;
      if (this.insideRoomId !== bAt.room.roomId) this.insideRoomId = bAt.room.roomId;
      if (bAt.rooms !== this.insideRoomsSource || this.insideRooms.length === 0) {
        this.insideRoomsSource = bAt.rooms;
        const seenRooms = new Set<string>();
        const list: { id: string; name: string }[] = [];
        for (const r of bAt.rooms) {
          if (seenRooms.has(r.roomId)) continue;
          seenRooms.add(r.roomId);
          list.push({ id: r.roomId, name: r.roomName });
        }
        const rKey = list.map((r) => `${r.id}:${r.name}`).join('|');
        if (rKey !== this.insideRoomsKey) {
          this.insideRoomsKey = rKey;
          this.insideRooms = list;
        }
      }
    } else if (this.insidePlaceId !== null || this.insidePlaceName !== null || this.insideRoomId !== null || this.insideRooms.length > 0) {
      this.insidePlaceId = null;
      this.insidePlaceName = null;
      this.insideRoomId = null;
      this.insideRoomsKey = '';
      this.insideRoomsSource = null;
      this.insideRooms = [];
    }
    this.build.update(ctrl);
    // The stage with words and pictures has nowhere to drag things about.
    if (!this.everything) this.arrange.update(ctrl);
    const me = ctrl.getPlayer();
    const area = ctrl.isOutside ? (ctrl.getOpenAirHere()?.label ?? ctrl.getOpenWorld().areaAt(me.x, me.z)) : null;
    if (this.area !== area) this.area = area;
    const ride = ctrl.getRide();
    const riding = ride?.spec.label ?? null;
    if (this.riding !== riding) this.riding = riding;
    const afloat = ride?.spec.by === 'boat';
    if (this.afloat !== afloat) this.afloat = afloat;
    if (this.aboard !== !!ride?.aboard) this.aboard = !!ride?.aboard;
    const seated = !!ride?.spec.deck?.low || !!ride?.spec.deck?.cab;
    if (this.seated !== seated) this.seated = seated;
    if (this.guest !== !!ride?.guestOf) this.guest = !!ride?.guestOf;
    if (this.cruising !== ctrl.cruising) this.cruising = ctrl.cruising;
    const craft = ride?.spec.air?.kind ?? null;
    if (this.craft !== craft) this.craft = craft;
    const out = ctrl.space;
    const space = out && ride ? (out.until === undefined ? 'near' : 'course') : null;
    if (this.space !== space) this.space = space;
    this.keepTogether(ctrl, game);
    const altitude = out || ride?.state.y === undefined ? null : Math.max(0, Math.round(ride.state.y - ctrl.groundAt(ride.state.x, ride.state.z)));
    if (this.altitude !== altitude) {
      const landed = altitude === null || this.altitude === null;
      this.altitude = altitude;
      // Taking off and touching down are saved as they happen.
      if (landed && craft && !out && !ride?.guestOf) session.mutate((g) => recordWorldPosition(g));
    }
    const kmh = ride ? Math.round(Math.hypot(ride.state.speed, out ? (ride.state.slide ?? 0) : 0, out ? (ride.state.vy ?? 0) : 0) * 3.6) : 0;
    if (this.speedKmh !== kmh) this.speedKmh = kmh;

    this.updateDrone(ctrl);
    this.updateAdrift(ctrl);
    if (!this.everything) this.updateAir(ctrl);
    else if (this.diving !== ctrl.diving) this.diving = ctrl.diving;
    if (this.casterVer !== session.version) {
      this.casterVer = session.version;
      const caster = spellsOf(game, game.player.id).length > 0;
      if (this.caster !== caster) this.caster = caster;
    }
    if (this.atWork && !this.busy && !session.timedActivity) this.atWork = false;
    if (this.atWork) ctrl.keepAtIt();
    this.fight.update(ctrl);
    this.angling.update(ctrl);
    if (!this.everything) this.wall.update(ctrl);
    this.updateTense(ctrl);
    if ((this.fight.view || this.tense) && this.caring) this.caring = null;
    if (this.tense && this.magic) this.magic = null;
    if (this.fight.view && this.magic) this.magic = null;
    if (this.magic && this.magicFor !== session.version) this.openSpells(this.magic.teacher);

    const slip = ctrl.takeSlip();
    if (slip)
      session.mutate((g) => {
        slipped(g, g.player.id, slip);
        recordWorldPosition(g);
      });
    // A light bump is nothing to speak of.
    const knocks = ctrl.takeKnocks().filter((k) => k.fell || k.jolt >= 0.5);
    if (knocks.length)
      session.mutate((g) => {
        for (const { who, ...k } of knocks) knocked(g, who === me.id ? g.player.id : who, k);
        recordWorldPosition(g);
      });
    const leaves = this.trail.due(game, ctrl);
    if (leaves) session.mutateLive(leaves);

    // Looking around costs little, but not every frame is needed. People move about, so look again now and then.
    const now = performance.now();
    const deck = ctrl.getDeck()?.aboard;
    const at = `${deck ? `${deck.x.toFixed(1)},${deck.z.toFixed(1)}|${deck.sits}|` : ''}${ctrl.getZone().zoneId}|${me.x.toFixed(1)}|${me.z.toFixed(1)}|${me.posture}|${riding}|${session.version}`;
    if (at !== this.checkedFor || now - this.checkedAt > 300) {
      this.checkedFor = at;
      this.checkedAt = now;
      const ti0 = perfProfiler.begin('sim.interactables');
      const reach = interactablesNear(game, ctrl, this.everything);
      perfProfiler.end('sim.interactables', ti0);
      const key = reach.map((i) => `${i.id}|${i.label}|${i.detail}|${i.blocked}|${i.hold}`).join('\n');
      if (key !== this.reachKey) {
        this.reachKey = key;
        this.reach = reach;
      }
      const places: NearbyPlaceChip[] = [];
      if (ctrl.isOutside && !this.insideBuilding && !this.riding && !this.area && !this.everything) {
        const seen = new Map<string, NearbyPlaceChip>();
        for (const d of ctrl.getOpenWorld().doorsNear(me.x, me.z, 220)) {
          if (d.wild) continue;
          const place = game.world.places[d.placeId];
          if (place?.hidden) continue;
          const distM = Math.max(0, Math.round(Math.hypot(d.x - me.x, d.z - me.z)));
          const prev = seen.get(d.placeId);
          if (!prev || distM < prev.distM) {
            seen.set(d.placeId, {
              placeId: d.placeId,
              label: d.label,
              distM,
              x: d.x,
              z: d.z,
              isHome: d.placeId === game.player.homeId,
            });
          }
        }
        places.push(...[...seen.values()].sort((a, b) => a.distM - b.distM).slice(0, 4));
      }
      const placesKey = places.map((p) => `${p.placeId}|${p.label}|${p.distM}|${p.isHome ? 1 : 0}`).join('\n');
      if (placesKey !== this.nearbyPlacesKey) {
        this.nearbyPlacesKey = placesKey;
        this.nearbyPlaces = places;
      }
      const people: NearbyPersonChip[] = [];
      if (!this.riding) {
        const seenIds = new Set<string>();
        const fromWorld = ctrl
          .getNpcsPresent()
          .filter((n) => n.kind === 'npc' && !!game.world.characters[n.id] && Math.abs((n.y ?? 0) - me.y) < 2.2)
          .map((n) => ({
            n,
            dist: Math.hypot(n.x - me.x, n.z - me.z),
          }))
          .filter((entry) => entry.dist <= 18)
          .sort((a, b) => a.dist - b.dist);
        for (const { n, dist } of fromWorld) {
          seenIds.add(n.id);
          people.push({
            id: n.id,
            label: shortActorLabel(n.name, !!game.rel(game.player.id, n.id).flags.knowsName),
            distM: Math.max(0, Math.round(dist)),
            x: n.x,
            z: n.z,
          });
        }
        if (!ctrl.isOutside || this.insideBuilding) {
          const placeId = this.insidePlaceId ?? game.player.location;
          const place = game.world.places[placeId];
          const activeRoomId = this.insideBuilding ? this.insideRoomId : currentRoomOf(game, placeId)?.id;
          const multiRoom = place ? roomsOfPlace(place).length > 1 : false;
          for (const c of game.presentAt(placeId, game.player.id)) {
            if (seenIds.has(c.id)) continue;
            if (multiRoom && activeRoomId) {
              const doing = residentDoing(game, c.id);
              if (doing && doing.room.id !== activeRoomId) continue;
            }
            seenIds.add(c.id);
            people.push({
              id: c.id,
              label: shortActorLabel(game.displayName(game.player.id, c.id), !!game.rel(game.player.id, c.id).flags.knowsName),
              distM: 2,
              x: me.x,
              z: me.z,
            });
          }
        }
        people.splice(3);
      }
      const peopleKey = people.map((p) => `${p.id}|${p.label}|${p.distM}`).join('\n');
      if (peopleKey !== this.nearbyPeopleKey) {
        this.nearbyPeopleKey = peopleKey;
        this.nearbyPeople = people;
      }
      const water = ctrl.angling ? [waterId(ctrl.angling.spot)] : [];
      const gale = !this.everything && ctrl.isOutside && !ctrl.aloft && isStormy(game.world) ? galeTrees(game, ctrl.getOpenWorld(), me) : [];
      const land = this.everything || !ctrl.isOutside ? null : landAhead(game, ctrl);
      ctrl.noteBeside([
        ...(land ? [landToken(land)] : []),
        ...water,
        ...gale,
        ...new Set(reach.flatMap((i) => i.beside ?? (i.kind === 'animal' ? [i.target!] : []))),
      ]);
      if (this.caring && !reach.some((i) => i.target === this.caring!.id || `logs:${i.target}` === this.caring!.id)) this.caring = null;
      const there = this.wanted && reach.find((i) => i.id === this.wanted!.id);
      if (there) {
        const { use } = this.wanted!;
        this.wanted = null;
        use(there);
      }
    }
    if (!ctrl.isOutside) {
      this.ground = null;
      return;
    }
    const ridesFor = `${Math.round(me.x)}|${Math.round(me.z)}|${session.version}`;
    if (ridesFor !== this.ridesFor) {
      this.ridesFor = ridesFor;
      this.rides = this.ridesFrom(ctrl);
    }
    if (!this.everything) {
      this.visitOpenGround(ctrl, now);
      this.visitWalkInHouse(ctrl);
    }
  }

  private readonly trail = new Trail();
  private updateAir(ctrl: WorldController): void {
    const game = session.game!;
    const said = ctrl.takeNotice();
    if (said) this.notice = said;
    const pushing = ctrl.getPushing();
    if (pushing.ripe) session.mutate(() => pushing.settle());
    const tumbling = ctrl.getTumbling();
    if (tumbling.ripe && !pushing.active) session.mutate(() => tumbling.settle());
    const breaks = tumbling.takeBreaks();
    if (breaks.length) {
      const meAt = ctrl.getPlayer();
      session.mutate((g) => {
        for (const imp of breaks) {
          if (imp.kind === 'break') {
            shatterThing(g, {
              ...(imp.pileId ? { pileId: imp.pileId } : {}),
              ...(imp.itemId ? { itemId: imp.itemId } : {}),
              ...(imp.smallHome ? { smallHome: imp.smallHome } : {}),
              place: imp.place,
              room: imp.room,
              x: imp.x,
              z: imp.z,
              y: imp.y,
              material: imp.material ?? 'glass',
              ...(imp.color ? { color: imp.color } : {}),
              ...(imp.accent ? { accent: imp.accent } : {}),
              label: imp.label,
              liquid: imp.liquid,
              speed: imp.speed,
            });
          } else if (imp.liquid) {
            markSpilled(g, {
              ...(imp.pileId ? { pileId: imp.pileId } : {}),
              place: imp.place,
              room: imp.room,
              x: imp.x,
              z: imp.z,
              liquid: imp.liquid,
              label: imp.label,
            });
          }
          if (imp.liquid && Math.hypot(meAt.x - imp.x, meAt.z - imp.z) < 0.7) {
            splashOn(g, g.player.id, imp.liquid, 0.2);
          }
        }
      });
      ctrl.syncFromGame(false);
    }
    this.lookAtHold(ctrl);
    this.hands.update(ctrl);
    this.claimKeys();
    const me = ctrl.getPlayer();
    const high = ctrl.flying ? Math.max(0, Math.round(me.y - ctrl.groundAt(me.x, me.z))) : 0;
    if (this.heightM !== high) this.heightM = high;
    if (this.flying !== ctrl.flying) {
      this.flying = ctrl.flying;
      // The flight is over: it takes its toll now, and where they came down is saved.
      if (!ctrl.flying) session.mutate((g) => recordWorldPosition(g));
    }
    if (this.swimming !== ctrl.swimming) {
      this.swimming = ctrl.swimming;
      // Out of the water again: what the swim took is charged now.
      if (!ctrl.swimming && !ctrl.washedUp)
        session.mutate((g) => {
          recordWorldPosition(g);
          drip(g, g.player.id);
        });
    }
    if (this.diving !== ctrl.diving) {
      this.diving = ctrl.diving;
      // Where they are down there, or that they came up, is saved.
      session.mutate((g) => recordWorldPosition(g));
    }
    const under = ctrl.under;
    const now = under && { metres: Math.round(under.metres), breath: under.breath === null ? null : Math.ceil(under.breath * 50) / 50 };
    if (now?.metres !== this.under?.metres || now?.breath !== this.under?.breath) this.under = now;
    if (ctrl.washedUp) {
      ctrl.washedUp = false;
      session.mutate((g) => recordWorldPosition(g));
      void session.perform('core-life.washed-ashore||');
    }
    const tree = ctrl.inTree;
    const treeM = tree && Math.max(1, Math.round(tree.up));
    if (this.treeM !== treeM) {
      // Up, or down again: that is saved.
      if ((this.treeM === null) !== (treeM === null)) session.mutate((g) => recordWorldPosition(g));
      this.treeM = treeM;
    }
    const metre = ctrl.takeClimbed();
    if (metre) this.testHold(ctrl, metre);
    const drop = ctrl.takeFall();
    if (drop !== null) session.mutate((g) => fellFromBuilding(g, g.player.id, drop));
    const hazard = ctrl.takeLineHazard();
    if (hazard)
      session.mutate((g) => {
        poleHazard(g, g.player.id, hazard.kind, hazard.metres);
        recordWorldPosition(g);
      });
    if (this.airFor === session.version) return;
    this.airFor = session.version;
    ctrl.pace = legsLeft(game, game.player.id);
    const flight = flightOf(game, game.player.id);
    this.air = { jump: jumpOf(game, game.player.id).reason, fly: flight && { label: flight.source.label, reason: flight.reason } };
  }

  /** Another metre of bark, or a stroke of the saw up there: do they still have hold? */
  private testHold(ctrl: WorldController, on: { id: string; kind: string; up: number }): void {
    let how: ReturnType<typeof fellFrom> | null = null;
    session.mutate((g) => {
      if (climbed(g, g.player.id, on)) how = fellFrom(g, g.player.id, on.up);
    });
    if (how) ctrl.loseHold(how === 'held');
  }

  private updateAdrift(ctrl: WorldController): void {
    const lock = ctrl.weightless ? ctrl.getDoorHome() : null;
    const air = ctrl.airLeft;
    const adrift =
      lock === null ? null : { metres: Math.round(lock), air: air === null ? null : Math.ceil((air / TANK) * 100) / 100, line: ctrl.loose.line };
    const prev = this.adrift;
    if (
      prev === null && adrift === null
        ? false
        : prev === null || adrift === null || prev.metres !== adrift.metres || prev.air !== adrift.air || prev.line !== adrift.line
    )
      this.adrift = adrift;
    if (ctrl.hauledIn) {
      ctrl.hauledIn = false;
      void session.perform('spacecraft.hauled-in||');
    }
  }

  private updateDrone(ctrl: WorldController): void {
    const game = session.game!;
    const d = ctrl.getDrone();
    if (d?.home) {
      this.drone = null;
      session.mutate((g) => {
        recordWorldPosition(g);
        stowDrone(g, g.player.id);
      });
      return;
    }
    const now = d && {
      label: d.kind.label,
      metres: Math.round(d.far(ctrl.getPlayer())),
      charge: Math.ceil(d.charge * 50) / 50,
      flies: d.kind.flies,
      homing: d.homing,
    };
    const prevDrone = this.drone;
    if (
      prevDrone === null && now === null
        ? false
        : prevDrone === null ||
          now === null ||
          prevDrone.label !== now.label ||
          prevDrone.metres !== now.metres ||
          prevDrone.charge !== now.charge ||
          prevDrone.flies !== now.flies ||
          prevDrone.homing !== now.homing
    )
      this.drone = now;
    // What is charging gets a little further every minute.
    const free =
      ctrl.isOutside && !d && !ctrl.getRide() && !ctrl.swimming && !ctrl.diving && !ctrl.weightless && !ctrl.space && !ctrl.angling && !ctrl.duel;
    const at = `${session.version}|${game.world.time}|${free}`;
    if (at === this.dronesFor) return;
    this.dronesFor = at;
    const list = free ? dronesWith(game, game.player.id).map(({ kind, reason }) => ({ id: kind.id, label: kind.label, reason })) : [];
    const prevList = this.drones;
    if (
      list.length !== prevList.length ||
      list.some((item, i) => item.id !== prevList[i]!.id || item.label !== prevList[i]!.label || item.reason !== prevList[i]!.reason)
    )
      this.drones = list;
  }
  /** Off it goes, from just in front of them. */
  sendOut(id: string): void {
    const { ctrl } = this;
    if (!ctrl) return;
    const { x, z, yawRad: yaw } = ctrl.getPlayer();
    const at = ctrl.getOpenWorld().nearestFree(x + Math.sin(yaw) * 1.1, z + Math.cos(yaw) * 1.1, 0.35);
    session.mutate((g) => {
      const no = sendDrone(g, g.player.id, id, { ...at, yaw });
      this.notice =
        no ??
        (this.drones.find((d) => d.id === id)?.label ?? 'It') + ': steer with the movement keys. It comes back by itself when the battery runs low.';
    });
  }
  private withDrone(id: string): void {
    const { ctrl } = this;
    const d = ctrl?.getDrone();
    if (!ctrl || !d) return;
    if (id === 'drone:home') d.comeHome();
    session.mutate((g) => {
      recordWorldPosition(g);
      const me = g.player.id;
      if (id === 'drone:photo') this.notice = takePhoto(g, me, whatIsBelow(ctrl.getOpenWorld(), d));
      else if (id === 'drone:drop') letGo(g, me);
      else if (id.startsWith('drone:take'))
        this.notice = takeHold(g, me) ? 'It has it. Bring it back to put it in your bag.' : 'It can’t get hold of that.';
    });
  }

  private trips: { game: Game; key: string; list: TripOption[] } | null = null;
  /** Where the game lets you travel from here. That changes with the game, not with every step you take. */
  private tripsFrom(game: Game): TripOption[] {
    const key = `${session.version}|${game.player.location}`;
    if (this.trips?.game !== game || this.trips.key !== key) this.trips = { game, key, list: tripOptions(game) };
    return this.trips.list;
  }

  private ridesFrom(ctrl: WorldController): RideChoice[] {
    const game = session.game!;
    const me = ctrl.getPlayer();
    const mine = vehiclesOf(game, game.player.id);
    const parked = new Map(
      ctrl
        .getLooseThings()
        .filter((t) => t.kind === 'vehicle')
        .map((t) => [t.id, t]),
    );
    const out: RideChoice[] = [];
    // Nobody rides off a roof.
    if (ctrl.isOutside && me.y - ctrl.groundAt(me.x, me.z) > 2) return out;
    const owned = new Set<string>();
    for (const v of mine) {
      const spec = rideSpecOf(game, v);
      if (!spec) continue;
      owned.add(spec.mode);
      const thing = parked.get(v.uid);
      if (v.at === null) out.push({ spec, uid: v.uid, reason: rideBlocked(game, spec) });
      else if (thing) {
        const metres = Math.hypot(thing.x - me.x, thing.z - me.z);
        if (metres > 150) continue;
        const far = metres > FETCH_M + spec.d / 2 ? `Your ${spec.label.toLowerCase()} is ${Math.round(metres)} m away.` : null;
        out.push({ spec, thing, uid: v.uid, reason: far ?? (v.broken ? wreckSays(game, v) : rideBlocked(game, spec)) });
      }
    }
    for (const thing of parked.values()) {
      if ((!thing.id.startsWith(CARGO_PREFIX) && !thing.id.startsWith(ROVER_PREFIX)) || !thing.spec) continue;
      const metres = Math.hypot(thing.x - me.x, thing.z - me.z);
      if (metres > 150) continue;
      const far = metres > FETCH_M + thing.spec.d / 2 ? `Your ${thing.spec.label.toLowerCase()} is ${Math.round(metres)} m away.` : null;
      out.push({ spec: thing.spec, thing, uid: thing.id, reason: far });
      owned.add(thing.spec.mode);
    }
    for (const a of ctrl.getHerd()) {
      const cart = [...parked.values()].find((t) => t.spec?.animal === a.id);
      const metres = Math.min(Math.hypot(a.x - me.x, a.z - me.z), cart ? Math.hypot(cart.x - me.x, cart.z - me.z) - cart.d / 2 : Infinity);
      const animal = metres < FETCH_M ? animalsOf(game.world)[a.id] : undefined;
      const spec = animal?.owner === game.player.id ? mountSpec(game, animal) : null;
      if (spec) out.push({ spec, reason: rideBlocked(game, spec) });
    }
    owned.add('horse').add('cart');
    // Rentals: whatever else the game offers from here.
    for (const r of availableRides(this.tripsFrom(game))) if (!owned.has(r.spec.mode)) out.push(r);
    return out;
  }

  /** Parks and quays have no door: being there for a moment is going in. */
  private visitOpenGround(ctrl: WorldController, now: number): void {
    const game = session.game!;
    const here = ctrl.getRide() || ctrl.aloft ? null : ctrl.getOpenAirHere();
    if (!here || here.placeId === game.player.location) {
      this.ground = null;
      return;
    }
    if (this.ground?.placeId !== here.placeId) this.ground = { placeId: here.placeId, since: now, done: false };
    if (this.ground.done || now - this.ground.since < SETTLE_MS || this.busy || session.timedActivity) return;
    this.ground.done = true;
    const door = describeDoor(game, here, ctrl);
    if (door?.blocked) this.notice = `${here.label}: ${door.blocked}`;
    else if (door) void this.enter(here.placeId);
  }

  /** Walking straight into a modular house updates your active location & room without leaving the open world. */
  private visitWalkInHouse(ctrl: WorldController): void {
    const game = session.game;
    if (!game || !ctrl.isOutside || ctrl.getRide() || ctrl.aloft || this.busy || session.timedActivity) return;
    if (ctrl.getOpenWorld().getInteriorMode() === 'low') return;
    const me = ctrl.getPlayer();
    const roomHere = ctrl.getOpenWorld().houseAt(me.x, me.z, me.y);
    if (!roomHere?.placeId) return;
    const place = game.world.places[roomHere.placeId];
    if (!place) return;
    if (game.player.location !== place.id) {
      const allowed = place.public || owns(place, game.player.id) || place.id === game.player.homeId;
      if (allowed) {
        session.mutate((g) => {
          g.emit('move', { who: g.player.id, to: place.id });
          enterRoom(g, place.id, roomHere.roomId);
          ctrl.noteWalkInPlace(place.id);
          recordWorldPosition(g);
        });
      }
      return;
    }
    // Only when it is another one, and one the place knows: this is looked at on every step, and every change is saved.
    if (currentRoomOf(game, place.id)?.id !== roomHere.roomId && roomsOfPlace(place).some((r) => r.id === roomHere.roomId)) {
      session.mutate((g) => {
        enterRoom(g, place.id, roomHere.roomId);
      });
    }
  }

  /** Walk up to something first, then use it. */
  whenReached(id: string, use: (i: Interactable) => void): void {
    this.wanted = { id, use };
  }

  forget(): void {
    this.wanted = null;
  }

  /** Use something in reach. False for what the stage has to do itself (stations and people). */
  use(i: Interactable): boolean {
    if (i.kind === 'station' || i.kind === 'person') return false;
    if (i.blocked) this.notice = i.blocked;
    else if (i.kind === 'door') void this.enter(i.target);
    else if (i.kind === 'hatch') this.useHatch();
    else if (i.kind === 'deck') this.onDeck(i.id, i.target);
    else if (i.kind === 'drone') this.withDrone(i.id);
    else if (i.kind === 'water') void this.atWater(i);
    else if (i.kind === 'sunken') void this.searchSunken();
    else if (i.kind === 'landmark') void this.exploreLandmark(i);
    else if (i.kind === 'civic') void this.readNotices(i);
    else if (i.kind === 'hazard') void this.useHazard(i);
    else if (i.kind === 'industry') void this.useIndustry(i);
    else if (i.kind === 'workshop') void this.useWorkshop(i);
    else if (i.kind === 'sanitation') void this.useSanitation(i);
    else if (i.kind === 'gathering') void this.useGathering(i);
    else if (i.kind === 'business') void this.useBusiness(i);
    else if (i.kind === 'justice') void this.useJustice(i);
    else if (i.kind === 'ceremony') void this.useCeremony(i);
    else if (i.kind === 'barn' || i.kind === 'caravan') void this.useEcologyOrCaravan(i);
    else if (i.kind === 'rail') this.useRailDepot(i);
    else if (i.kind === 'door-toggle' && i.target) {
      this.ctrl?.getOpenWorld().toggleDoor(i.target);
      session.version++;
    } else if (i.kind === 'external') void this.useExternalInteractable(i);
    else if (i.kind === 'isru' || i.kind === 'hydro') void this.useIsru(i);
    else if (i.kind === 'adrift') void this.atHull(i);
    else if (i.kind === 'shove') this.atWheels(i);
    else if (i.kind === 'way') this.usePortal(i.portal!, true);
    else if (i.kind === 'held') void this.decide(i.target!);
    else if (i.kind === 'vehicle') {
      const thing = this.ctrl?.getLooseThings().find((t) => t.kind === 'vehicle' && t.id === i.target);
      if (thing && i.spec) this.ride({ spec: i.spec, thing, ...(i.spec.animal ? {} : { uid: thing.id }), reason: null });
    } else if (i.kind === 'item') void this.pickUp(i.target!);
    else if (i.kind === 'shards') void this.sweepShards();
    else if (i.kind === 'animal') void this.tendAnimal(`animals.pet||${i.target}`, i.target!);
    else if (i.kind === 'bed') this.atBed(i.target!);
    else if (i.kind === 'tree') this.atTree(i);
    else if (i.kind === 'land' && i.target?.startsWith('terrain:')) this.editTerrain(i.target);
    else if (i.kind === 'structure' && i.target?.startsWith('structure:')) this.handleStructureInteract(i.target);
    else if (i.kind === 'plant' || i.kind === 'plot' || i.kind === 'house' || i.kind === 'land') this.care(i.target!);
    else if (i.kind === 'ladder') {
      if (i.target === 'up') this.ctrl?.climbLadderBy(1.5);
      else if (i.target === 'down') this.ctrl?.climbLadderBy(-Infinity);
      else if (i.ladder) this.ctrl?.climbLadder(i.ladder);
    } else if (i.kind === 'pole') {
      if (i.target === 'up') this.ctrl?.climbPoleBy(1.5);
      else if (i.target === 'down') this.ctrl?.climbPoleBy(-Infinity);
      else if (i.target === 'wire-fwd') this.ctrl?.climbPoleBy(1);
      else if (i.target === 'wire-back') this.ctrl?.climbPoleBy(-1);
      else if (i.target === 'drop') this.ctrl?.leaveLineClimb(true);
      else if (i.target === 'cross' && i.spanId) this.ctrl?.crossWire(i.spanId);
      else if (i.pole) this.ctrl?.climbPole(i.pole);
    } else if (i.kind === 'gas-valve' && i.gasValve) {
      const v = i.gasValve;
      session.mutate((g) => {
        const closed = !isGasShutOff(g.world, v.id);
        shutOffGas(g, v.id, closed);
        this.notice = closed ? `${v.label} shut off.` : `${v.label} opened.`;
      });
    } else if (i.kind === 'manhole' && i.manhole) {
      void this.enter(sewerId(i.manhole.district), i.manhole.roomId);
    } else if (i.kind === 'plumbing' && i.plumbing) {
      const p = i.plumbing;
      if (lateralBackedAt(session.game!.world, p.placeId)) {
        void this.light(i);
      } else {
        session.mutate((g) => {
          const closed = toggleStopcock(g, p.placeId);
          recordWorldPosition(g);
          this.notice = closed ? `${p.label} water stopcock turned off.` : `${p.label} water stopcock turned on.`;
        });
      }
    } else if (i.kind === 'lamp' || i.kind === 'well') void this.light(i);
    else if (i.kind === 'fish') void this.fish(i);
    else if (i.kind === 'spar') void this.spar(i.target!);
    else if (i.kind === 'foe') void this.spar(i.target!, 'combat.fight');
    else if (i.kind === 'teach') this.openSpells(i.target!);
    else if (i.kind === 'surface') this.choosePut(i.surface!);
    else if (i.kind === 'seat') this.ctrl?.sitAt(i.x, i.z);
    return true;
  }

  private armedBreak: { id: string; untilMs: number } | null = null;

  private handleStructureInteract(raw: string, forceOp?: 'break' | 'repair' | 'service'): void {
    let payload: {
      op: 'break' | 'repair' | 'service';
      targetKind: DamageTargetKind;
      targetId: string;
      x: number;
      z: number;
      label: string;
      districtId?: string;
      isUtility?: boolean;
    };
    try {
      payload = JSON.parse(raw.slice('structure:'.length));
    } catch {
      return;
    }
    const op = forceOp ?? payload.op;
    if (op === 'service') {
      session.mutate((g) => {
        const res = callRepairService(g, payload.targetId, { actorId: g.player.id });
        this.armedBreak = null;
        this.notice = res.ok ? (res.notice ?? `Technician repaired ${payload.label}.`) : (res.reason ?? 'Could not call repair service.');
        recordWorldPosition(g);
      });
      return;
    }
    if (op === 'repair') {
      session.mutate((g) => {
        const ok = repairStructure(g, payload.targetId, { full: true, actorId: g.player.id, checkRequirements: true });
        this.armedBreak = null;
        this.notice = ok ? `Repaired ${payload.label} (+2 Making).` : `You lack the tools, skill, or materials to repair ${payload.label}.`;
        recordWorldPosition(g);
      });
      return;
    }
    const confirmed = this.armedBreak?.id === payload.targetId && Date.now() <= this.armedBreak.untilMs;
    session.mutate((g) => {
      const res = applyStructureDamage(g, {
        targetKind: payload.targetKind,
        targetId: payload.targetId,
        label: payload.label,
        amount: 55,
        cause: 'tool',
        actorId: g.player.id,
        x: payload.x,
        z: payload.z,
        ...(payload.districtId ? { districtId: payload.districtId } : {}),
        isPublic: true,
        isUtility: !!payload.isUtility,
        confirmedGuard: confirmed,
      });
      if (res.guarded) {
        this.armedBreak = { id: payload.targetId, untilMs: Date.now() + 4500 };
        this.notice = `${res.guardWarning ?? 'Protected property.'} Press [E] again to confirm.`;
        return;
      }
      this.armedBreak = null;
      if (res.justBroke) {
        const drops = res.salvaged.map((s) => `+${s.qty} ${g.content.items.get(s.itemId)?.label ?? s.itemId}`).join(', ');
        const tail = res.consequence?.notice ?? `${payload.label} broken.`;
        this.notice = drops ? `${tail} Salvaged: ${drops}.` : tail;
      } else if (res.record) {
        this.notice = `Damaged ${payload.label} (${res.record.integrity}/${res.record.maxIntegrity} HP).`;
      }
      recordWorldPosition(g);
    });
  }

  private editTerrain(target: string): void {
    const [, op, layerRaw, txRaw, tzRaw] = target.split(':');
    const layer = Number(layerRaw ?? 0);
    const tx = Number(txRaw ?? 0);
    const tz = Number(tzRaw ?? 0);
    if (!Number.isFinite(tx) || !Number.isFinite(tz)) return;
    session.mutate((g) => {
      if (op === 'dig') {
        const res = digTerrainAt(g, tx, tz, { layer, depthMm: 600 });
        const drop = res.yielded ? ` (+${res.yielded.qty} ${g.content.items.get(res.yielded.itemId)?.label ?? res.yielded.itemId})` : '';
        const warn = res.shoring && !res.shoring.stable ? ' — unsupported span, shore soon.' : '.';
        this.notice = `Dug ${res.material}${drop}${warn}`;
      } else if (op === 'fill') {
        fillTerrainAt(g, tx, tz, { layer, depthMm: 600 });
        this.notice = layer < 0 ? 'Backfilled tunnel cell.' : 'Filled excavation.';
      } else if (op === 'grade') {
        gradeTerrainAt(g, tx, tz, { targetDepthMm: 0 });
        this.notice = 'Graded ground level.';
      } else if (op === 'shore') {
        const res = shoreTerrainAt(g, tx, tz, { layer });
        this.notice = `Shored tunnel with ${res.material.replace(/-/g, ' ')}.`;
      } else if (op === 'pave') {
        const res = paveTerrainAt(g, tx, tz);
        this.notice = `Paved surface with ${res.material}.`;
      }
      recordWorldPosition(g);
    });
  }

  /** Go up to someone. A passer-by stops for a word; everyone else is already where they mean to be. */
  greet(id: string): void {
    const game = session.game;
    const walker = this.ctrl?.getNpcsInRoom().find((n) => n.id === id);
    if (!game || !walker || game.world.characters[id]?.location !== STREET) return;
    session.mutate((g) => {
      if (stopResident(g, id, { x: Math.round(walker.x * 100) / 100, z: Math.round(walker.z * 100) / 100 }))
        this.notice = `${walker.name} stops for a moment.`;
    });
  }

  /** A doorway inside a building: another room, or the way out. */
  usePortal(portal: Pick<WorldPortal, 'kind' | 'label' | 'targetRoomId'> & Partial<WorldPortal>, atOnce = false): void {
    if (portal.kind === 'stairs' && !atOnce) {
      // Stairs are walked. Far enough along them, you are on the next storey.
      if (this.ctrl?.isClimbing(portal)) session.mutate(() => this.ctrl?.climb());
      else this.ctrl?.takeStairs(portal);
    } else if ((portal.kind === 'door' || portal.kind === 'stairs') && portal.targetRoomId) {
      const target = portal.targetRoomId;
      session.mutate(() => this.ctrl?.enterRoomById(target));
      this.notice = `Entered ${portal.label.replace(/^(To|Up to|Down to) /, '')}`;
    } else if (portal.kind === 'exit') this.goOutside();
  }

  /** Up onto the roof, or back in from it. */
  private useHatch(): void {
    session.mutate((game) => {
      if (this.ctrl?.useHatch()) this.notice = this.ctrl.isOutside ? 'You climb out onto the roof.' : 'You climb back down.';
      recordWorldPosition(game);
    });
  }

  /** Something to do outside a ship, at arm's length. */
  private async atHull(i: Interactable): Promise<void> {
    if (this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      session.mutate((g) => {
        if (this.everything) {
          this.ctrl?.goBeside(i.beside![0]!);
          this.ctrl?.noteBeside(i.beside!);
        }
        this.ctrl?.loose.halt();
        recordWorldPosition(g);
      });
      const res = await session.perform(i.target!);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
    }
  }
  /** On or off the end of the line. */
  toggleLine(): void {
    const { ctrl } = this;
    if (!ctrl?.weightless) return;
    ctrl.setLine(!ctrl.loose.line);
    this.notice = ctrl.loose.line
      ? 'You clip on. It’s only a click, but you feel better for it.'
      : 'You unclip. Nothing is holding you to anything now. You have the jets, and as much air as the needle says.';
    session.mutate((g) => recordWorldPosition(g));
  }
  reelIn(): void {
    if (this.ctrl && !this.ctrl.reelIn()) this.notice = 'There is no straight way back from here. Get clear of the hull first.';
  }

  /** Go through a wreck or a ruin on the bottom. */
  private async searchSunken(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform('core-life.search-sunken||');
      if (!res.ok) this.notice = res.reason ?? 'There is nothing here.';
    } finally {
      this.busy = false;
    }
  }

  private async useIndustry(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to operate facility right now.';
      else this.notice = `${i.verb}: ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  private async useSanitation(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      this.ctrl?.noteBeside(i.beside ?? []);
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to operate sanitation site right now.';
      else this.notice = `${i.verb}: ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  private async useGathering(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      this.ctrl?.noteBeside(i.beside ?? []);
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to join gathering right now.';
      else this.notice = `${i.verb}: ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  private async useExternalInteractable(i: Interactable): Promise<void> {
    const g = session.game;
    if (!g || !i.target) return;
    const place = g.world.places[g.player.location];
    if (!place) return;
    const furnIds = furnitureInPlace(g, place.id).map((f) => f.id);
    const me = this.ctrl?.getPlayer();
    const outside = !!this.ctrl?.isOutside;
    const activeHouseRoom = outside && me ? this.ctrl!.getOpenWorld().houseAt(me.x, me.z, me.y) : null;
    const isOutdoors = outside && !activeHouseRoom;
    const roomId = activeHouseRoom ? activeHouseRoom.roomId : outside ? null : (this.ctrl?.getZone()?.room.id ?? null);
    const roomKind = activeHouseRoom
      ? activeHouseRoom.kind
      : outside
        ? null
        : (this.ctrl?.getZone()?.plan?.templateKind ?? this.ctrl?.getZone()?.room.kind ?? null);
    const ext = externalInteractablesOf({
      game: g,
      placeId: place.id,
      roomId,
      roomKind,
      isOutdoors,
      actorId: g.player.id,
      placeTags: place.tags,
      furnitureIds: furnIds,
      actorAge: g.player.age,
    }).find((e) => e.id === i.target);
    if (!ext) return;
    let msg = '';
    session.mutate((game) => {
      const res = ext.onUse({
        game,
        placeId: place.id,
        roomId,
        roomKind,
        isOutdoors,
        actorId: game.player.id,
        placeTags: place.tags,
        furnitureIds: furnIds,
      });
      if (typeof res === 'string') msg = res;
      else if (res && typeof res.message === 'string') msg = res.message;
    });
    if (msg) this.notice = msg;
  }

  private async useBusiness(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      this.ctrl?.noteBeside(i.beside ?? []);
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Open Ownership → Businesses to manage this venue.';
      else this.notice = `${i.label}: shift worked — manage roster & P&L in Ownership → Businesses.`;
    } finally {
      this.busy = false;
    }
  }

  private async useJustice(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      this.ctrl?.noteBeside(i.beside ?? []);
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Check Me → Where you live for active council motions & court docket.';
      else this.notice = `${i.verb}: ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  private async useCeremony(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      this.ctrl?.noteBeside(i.beside ?? []);
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to begin ceremony right now.';
      else this.notice = `Celebrated ${i.label}!`;
    } finally {
      this.busy = false;
    }
  }

  private useRailDepot(i: Interactable): void {
    this.record();
    this.notice = `${i.label}: choose a destination to travel by rail.`;
    this.openTravel();
  }

  private async useEcologyOrCaravan(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      this.ctrl?.noteBeside(i.beside ?? []);
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to complete that action right now.';
      else this.notice = `${i.verb}: ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  private async useWorkshop(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      this.ctrl?.noteBeside(i.beside ?? []);
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to use workshop right now.';
      else this.notice = `${i.verb}: ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  private async useHazard(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to act on building hazard right now.';
      else this.notice = `${i.verb}: ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  private async readNotices(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to read notices right now.';
      else this.notice = `Read ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  /** Explore and sample a surface landmark or History Simulator ruin. */
  private async exploreLandmark(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to explore landmark right now.';
      else this.notice = `Explored ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  private async useIsru(i: Interactable): Promise<void> {
    if (this.busy || !i.target) return;
    this.busy = true;
    try {
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(i.target);
      if (!res.ok) this.notice = res.reason ?? 'Unable to use refinery right now.';
      else this.notice = `${i.verb}: ${i.label}.`;
    } finally {
      this.busy = false;
    }
  }

  /** For the views where you choose: down to the water, and in or out on it. */
  private async atWater(i: Interactable): Promise<void> {
    if (this.busy || session.timedActivity) return;
    if (i.target === 'up') {
      this.ctrl?.comeAshore();
      session.mutate((g) => recordWorldPosition(g));
      return;
    }
    this.busy = true;
    try {
      session.mutate((g) => {
        this.ctrl?.goTo(i.x, i.z);
        recordWorldPosition(g);
      });
      const res = await session.perform(`${i.target}||`);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
    }
  }

  goOutside(): void {
    const no = session.game && whyNoWayOut(session.game, session.game.player.id);
    if (no) return void (this.notice = no);
    let out = false;
    session.mutate((game) => {
      out = !!this.ctrl?.stepOutside();
      recordWorldPosition(game);
    });
    // Somewhere that isn't on the map still has its travel menu.
    if (out)
      this.notice = this.ctrl?.weightless ? 'The lock opens, and there is no outside to step on to. You push off, gently.' : 'You step outside.';
    else this.openTravel();
  }

  openTravel(): void {
    ui.open('act', null, { path: ['Go'] });
  }

  /** Go in at a door (or manhole directly into a specific sewer tunnel room). */
  async enter(placeId: string | undefined = this.door?.target, roomId?: string): Promise<void> {
    const ctrl = this.ctrl;
    const game = session.game;
    if (!placeId || !ctrl || !game || this.busy || session.timedActivity) return;
    if (placeId === game.player.location) {
      session.mutate((g) => {
        if (!ctrl.walkIntoBuildingRoom(placeId, roomId)) ctrl.goInside(roomId);
        recordWorldPosition(g);
      });
      return;
    }
    this.busy = true;
    try {
      if (!game.world.places[placeId]) session.mutate((g) => discoverPlace(g, caveBehind(g, { placeId })));
      const res = await session.perform(`core-life.arrive||${placeId}`);
      if (!res.ok) {
        this.notice = res.reason ?? 'That did not work.';
      } else {
        session.mutate((g) => {
          if (roomId) enterRoom(g, placeId, roomId);
          if (ctrl.isOutside || ctrl.getOpenWorld().buildingOf(placeId)) {
            if (!ctrl.walkIntoBuildingRoom(placeId, roomId) && roomId) ctrl.goInside(roomId);
          } else if (roomId) {
            ctrl.goInside(roomId);
          }
          recordWorldPosition(g);
        });
      }
    } finally {
      this.busy = false;
    }
  }

  /** Walk toward an outdoor venue door, or step right inside when already nearby. */
  walkOrEnterPlace(placeId: string): void {
    const ctrl = this.ctrl;
    const game = session.game;
    if (!ctrl || !game || this.busy || session.timedActivity) return;
    const door = ctrl.getOpenWorld().doorOf(placeId) ?? this.nearbyPlaces.find((p) => p.placeId === placeId);
    if (!door) {
      void this.enter(placeId);
      return;
    }
    const me = ctrl.getPlayer();
    if (Math.hypot(door.x - me.x, door.z - me.z) <= 4.5) {
      void this.enter(placeId);
      return;
    }
    ctrl.setWalkTarget(door.x, door.z);
    this.notice = `Walking to ${door.label}…`;
  }

  /** Walk up to a nearby resident and launch inline in-world conversation when available. */
  async approachAndTalk(npcId: string): Promise<void> {
    const ctrl = this.ctrl;
    const game = session.game;
    if (!ctrl || !game || this.busy || session.timedActivity) return;
    this.greet(npcId);
    const me = ctrl.getPlayer();
    const npc = ctrl.getNpcsPresent().find((n) => n.id === npcId);
    if (npc && Math.hypot(npc.x - me.x, npc.z - me.z) > 1.8) ctrl.setWalkTarget(npc.x, npc.z);
    const talkOpt = game.options(game.player.id).find((o) => o.enabled && o.actionId === 'talk.start' && o.target === npcId);
    if (talkOpt) {
      const res = await session.perform(talkOpt.key);
      if (!res.ok && res.reason) this.notice = res.reason;
      return;
    }
    ui.open('person', null, { id: npcId });
  }

  private updateTense(ctrl: WorldController): void {
    const game = session.game!;
    if (this.squaring) {
      const k = Math.min(1, (performance.now() - this.squaringFrom) / HOLD_MS);
      const there = this.reach.some((i) => i.kind === 'person' && i.target === this.squaring!.id && i.hold);
      if (!there || this.busy || session.timedActivity) this.squaring = null;
      else if (k >= 1) {
        const { id } = this.squaring;
        this.squaring = null;
        // Someone on their way past has to be stopped first.
        this.greet(id);
        this.notice = null;
        void this.decide(`combat.face|${id}|`);
      } else this.squaring = { ...this.squaring, k };
    }
    const s = standoffOf(game.world);
    // Out on a pledge they walk up to it themselves.
    const near = !game.player.flags.onBail || ctrl.atTheBench();
    if (this.tenseFor !== session.version || this.nearBench !== near) {
      this.nearBench = near;
      const held = heldNow(game, near);
      if (JSON.stringify(this.held) !== JSON.stringify(held)) this.held = held;
    }
    if (this.tenseFor !== session.version) {
      this.tenseFor = session.version;
      const was = this.tense;
      const now = tenseHere(game);
      if (JSON.stringify(was) !== JSON.stringify(now)) this.tense = now;
      // So could being near somebody who bites. Once an hour is enough.
      if (inDanger(game, game.player.id) && !(Math.abs(game.world.time - this.keptAt) < 60)) {
        this.keptAt = game.world.time;
        void session.keepBefore().catch(() => undefined);
      }
      // They came looking for you, and it could end badly.
      if (s?.by === 'them' && was?.kind !== 'standoff' && deadly(game) && !doomed(game, game.player.id))
        void session.keepBefore().catch(() => undefined);
      ctrl.setTension(
        now && now.kind !== 'law'
          ? { kind: now.kind === 'brawl' ? 'brawl' : 'faced', with: now.with, mood: s?.mood, look: true }
          : this.sideShow(game),
      );
    }
    if (!s || this.everything || this.busy) return;
    // Walking off is an answer too.
    const them = ctrl.getNpcsInRoom().find((n) => n.id === s.foe);
    const me = ctrl.getPlayer();
    if (them && Math.hypot(them.x - me.x, them.z - me.z) > WALKED_OFF) void this.decide('combat.back||');
  }
  /** A fight you have decided to stay out of still goes on. */
  private sideShow(game: Game): { kind: 'brawl'; with: string[]; look: boolean } | null {
    const w = brawlOf(game.world);
    return w && w.place === game.player.location ? { kind: 'brawl', with: [w.a, w.b], look: false } : null;
  }

  /** How much of the bottom of the screen is taken up by a fight, or by the moment before one. */
  get covers(): number {
    return this.fight.view ? this.fight.height : this.tense ? this.tenseHeight : this.held ? this.heldHeight + 52 : 0;
  }

  /** Begin to square up to someone: it only counts if it is held. */
  square(id: string | null): void {
    if (!id) {
      if (this.squaring) this.notice = 'Hold it to square up to them.';
      this.squaring = null;
    } else if (!this.squaring) {
      this.squaringFrom = performance.now();
      this.squaring = { id, k: 0 };
    }
  }

  /** One of the choices of a tense moment. */
  async decide(key: string): Promise<void> {
    if (this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      this.record();
      const res = await session.perform(key);
      if (!res.ok) this.notice = res.reason ?? 'Not now.';
    } finally {
      this.busy = false;
    }
  }

  /** X held near someone, and the numbers when there is something to decide. True when the key was one of these. */
  press(e: KeyboardEvent): boolean {
    if (this.fight.view) return false;
    if (this.arrange.press(e)) return true;
    if (this.build.press(e, this.ctrl ?? undefined)) return true;
    const k = e.key.toLowerCase();
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (this.pressHold(e, k) || this.pressHands(e, k))) return true;
    if (k === 'h' && !e.repeat && this.ctrl?.isOutside) {
      const h = this.reach.find((i) => i.kind === 'house');
      if (h) {
        e.preventDefault();
        this.caring = null;
        this.build.open(h.id.slice('house:'.length), undefined, this.ctrl);
        return true;
      }
    }
    if (this.tense && /^[1-9]$/.test(k)) {
      const c = this.tense.choices[Number(k) - 1];
      if (!c) return false;
      e.preventDefault();
      if (!e.repeat && !c.reason) void this.decide(c.key);
      return true;
    }
    if (k !== 'x' || this.tense || this.keyed('x')) return false;
    const who = this.reach.find((i) => i.hold);
    if (!who) return false;
    e.preventDefault();
    if (!e.repeat) this.square(who.target!);
    return true;
  }
  release(e: KeyboardEvent): void {
    const k = e.key.toLowerCase();
    if (k === 'x') this.square(null);
    if (k === 'q' || k === 'r') this.turnPiece(0);
    if (k === 'z') this.throwPiece();
    this.hands.release(k);
  }
  /** The window has lost the keyboard: nothing is held any more. */
  letGo(): void {
    this.turnPiece(0);
    this.hands.letGo();
    this.square(null);
    this.fight.letGo();
  }

  /** Take up a wooden sword against someone here. */
  private async spar(foe: string, action = 'combat.spar'): Promise<void> {
    if (this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      this.record();
      const res = await session.perform(`${action}||${foe}`);
      if (!res.ok) this.notice = res.reason ?? 'Not now.';
    } finally {
      this.busy = false;
    }
  }

  /** What a key does right here: E for the first thing in reach, X to start a real fight, which E never does. */
  keyed(key: string): Interactable | null {
    if (this.fight.view || (key !== 'e' && key !== 'x')) return null;
    return this.reach.find((i) => (i.kind === 'foe') === (key === 'x')) ?? null;
  }

  /** The other thing to do about something in reach. */
  async more(i: Interactable): Promise<void> {
    if (i.kind === 'house') {
      this.caring = null;
      return this.build.open(i.id.slice('house:'.length), undefined, this.ctrl ?? undefined);
    }
    if (i.kind === 'land' && i.target?.startsWith('terrain:')) {
      const parts = i.target.split(':');
      const layer = Number(parts[2] ?? 0);
      const tx = Number(parts[3] ?? 0);
      const tz = Number(parts[4] ?? 0);
      const op = i.more === 'Shore' ? 'shore' : i.more === 'Grade' ? 'grade' : i.more === 'Pave' ? 'pave' : 'fill';
      return this.editTerrain(`terrain:${op}:${layer}:${tx}:${tz}`);
    }
    if (i.kind === 'structure' && i.target?.startsWith('structure:')) {
      return this.handleStructureInteract(i.target, i.more?.startsWith('Call help') ? 'service' : i.more === 'Repair' ? 'repair' : undefined);
    }
    if (i.kind === 'animal' || i.kind === 'bed') return this.care(i.target!);
    if (i.kind === 'vehicle' && i.target?.startsWith(CARGO_PREFIX)) return this.care(i.target);
    if (i.kind === 'item') return this.care(`logs:${i.target}`);
    if (i.kind !== 'foe' || this.busy) return;
    this.busy = true;
    try {
      this.record();
      const res = await session.perform('combat.pay');
      if (!res.ok) this.notice = res.reason ?? 'Not now.';
    } finally {
      this.busy = false;
    }
  }

  /** What a teacher or a book has to teach, or with no teacher, what they can cast here and on whom. */
  openSpells(teacher: string | null = null): void {
    const game = session.game;
    if (!game) return;
    this.record();
    this.magicFor = session.version;
    const theme = magicThemeOf(game);
    const choices = game
      .options(game.player.id, { action: teacher ? 'magic.learn' : 'magic.cast' })
      .filter((o) => !teacher || o.variant?.startsWith(`${teacher}>`))
      .map((o) => {
        const [a, b] = (o.variant ?? '').split('>') as [string, string];
        const spell = spellHere(game, teacher ? b : a);
        return {
          key: o.key,
          label: teacher || !spell ? o.label.replace(/^(Cast|Learn) a spell[:,]? */, '') : `${spell.label}: ${this.briefly(b)}`,
          note: spell?.description ?? '',
          reason: o.enabled ? null : (o.reason ?? 'Not now.'),
          tint: spell?.tint,
          look: spell?.look,
          on: teacher ? undefined : b,
        };
      });
    // Learned the last of it.
    if (teacher && !choices.length) this.magic = null;
    else
      this.magic = {
        teacher,
        title: teacher ? 'Learn a spell' : theme.craft,
        note: `${theme.energy}: ${Math.round(focusOf(game, game.player.id))} of 100`,
        choices,
      };
  }

  /** Someone here in a word or two: "yourself", "Hazel", "the broad woman". */
  private briefly(id: string): string {
    const game = session.game!;
    if (id === game.player.id) return 'yourself';
    const name = game.displayName(game.player.id, id);
    const short = shortActorLabel(name, name === game.world.characters[id]?.name);
    return /^[a-z]/.test(short) && !/^(an?|the) /.test(short) ? `the ${short}` : short;
  }

  async doSpell(c: SpellChoices['choices'][number]): Promise<void> {
    const { ctrl } = this;
    if (!session.game || !ctrl || this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      this.record();
      const me = ctrl.getPlayer();
      const on = c.on === session.game.player.id ? me : ctrl.getNpcsPresent().find((n) => n.id === c.on);
      if (on) {
        const hand = { x: me.x + Math.sin(me.yawRad) * 0.5, y: 1.4, z: me.z + Math.cos(me.yawRad) * 0.5 };
        ctrl.fx.add((c.look ?? 'glow') as FxKind, hand, { x: on.x, y: c.look === 'glow' ? 0 : 1.1, z: on.z }, c.tint);
      }
      const res = await session.perform(c.key);
      if (!res.ok) this.notice = res.reason ?? 'Not now.';
    } finally {
      this.busy = false;
    }
  }

  choosePut(top: Surface): void {
    const game = session.game;
    if (!game) return;
    // The table they have just leant on comes to rest first.
    if (this.ctrl?.getPushing().active || this.ctrl?.getTumbling().active) {
      session.mutate((g) => settlePushing(g));
      this.ctrl.syncFromGame(false);
    }
    const surface = (this.ctrl && sameTop(this.ctrl.getSurfaces(), top)) ?? top;
    const choices = thingsToPutOn(game, surface);
    this.putting = choices.length ? { surface, choices } : null;
  }

  /** Put it there, and keep choosing while there is more to put down. */
  putOn(item: string): void {
    const { putting, ctrl } = this;
    if (!putting || !ctrl) return;
    this.record();
    session.mutate((g) => {
      this.notice = putOnSurface(g, putting.surface, item, ctrl.getPlayer());
    });
    this.choosePut(putting.surface);
  }

  /** What can be done for an animal in reach. Greyed-out things say why. */
  care(id: string): void {
    const game = session.game;
    if (game && /^(tree|soil|logs)\b/.test(id)) {
      this.record();
      this.caredFor = session.version;
      const at = this.reach.find((i) => i.target === id);
      const [, x, z] = id.split(':');
      const cut = cutTrees(game.world)[`${x}:${z}`];
      this.caring = treeCare(
        game,
        id,
        id.startsWith('tree:') && at ? { kind: at.beside![0]!.split(':')[1]!, says: cut || at.detail ? at.detail! : '' } : null,
        this.ctrl?.inTree ?? null,
      );
      return;
    }
    if (game && id.startsWith(CARGO_PREFIX)) {
      this.record();
      this.caredFor = session.version;
      this.caring = cargoCare(game, id);
      return;
    }
    if (game && /^(house|land):/.test(id)) {
      this.record();
      this.caredFor = session.version;
      this.caring = houseCare(game, id);
      return;
    }
    if (game && /^(wild:|plot$)/.test(id)) {
      this.record();
      this.caredFor = session.version;
      this.caring = groundCare(game, id, this.reach.find((i) => i.target === id) ?? null);
      return;
    }
    if (game && id.includes('#')) {
      this.record();
      this.caredFor = session.version;
      this.caring = bedCare(game, id);
      return;
    }
    const a = game && animalsOf(game.world)[id];
    if (!a) {
      this.caring = null;
      return;
    }
    this.record();
    this.caredFor = session.version;
    const me = game.player.id;
    const choices: CareChoice[] = ANIMAL_ACTIONS.flatMap((action) =>
      game
        .options(me, { action })
        .filter((o) => o.variant === id)
        .map((o) => ({ key: o.key, label: o.label, reason: o.enabled ? null : (o.reason ?? 'Not now.') })),
    );
    const needs = animalNeeds(game, a);
    this.caring = {
      id,
      name: a.name,
      feeling: `${animalCondition(needs)}, ${animalFeeling(a, me)}`,
      bond: Math.round(bondOf(a, me)),
      needs: [
        { label: 'Fed', value: needs.food },
        { label: 'Coat', value: needs.coat },
        { label: 'Rested', value: needs.rest },
        { label: 'Company', value: needs.company },
      ],
      choices,
    };
  }

  readonly angling = new AnglingState();
  /** Drawing on walls and signs. */
  readonly wall = new WallState();
  readonly build = new HouseBuildState();
  /** Arranging the room one is in. */
  readonly arrange = arranger;
  /** Cast a line; or, where that is chosen and not played, do the next thing about it. */
  private async fish(i: Interactable): Promise<void> {
    if (this.busy || !this.ctrl) return;
    if (!this.everything && i.cast) return this.angling.cast(this.ctrl, i.cast, (text) => (this.notice = text));
    this.busy = true;
    try {
      this.record();
      const res = await session.perform(i.target!);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
    }
  }

  /** Do the thing a bed most wants, or show what can be done. */
  private atBed(id: string): void {
    const bed = session.game && id !== ALL_BEDS ? savedBed(session.game, id) : undefined;
    const key = bed && bedWants(session.game!, bed).key;
    if (key) void this.tend(key, id);
    else this.care(id);
  }

  /** Busy at a bed for as long as the job takes. */
  private atWork = false;
  /** Do something for an animal, or at a bed. */
  async tend(key: string, id: string): Promise<void> {
    if (key === BUILD_HAND) {
      this.caring = null;
      return this.build.open(id.slice('house:'.length), undefined, this.ctrl ?? undefined);
    }
    if (key === DRAW) {
      this.caring = null;
      return ui.open('house');
    }
    if (key.startsWith('building.')) return this.runBuild(key, id);
    if (key.startsWith('timber.') || /^(foraging\.pick|farming\.make)/.test(key)) return this.cutWood(key);
    if (!id.includes('#')) return this.tendAnimal(key, id);
    if (!session.game || this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      this.record();
      const me = this.ctrl?.getPlayer();
      const beds = (this.ctrl?.getLooseThings() ?? []).filter((t) => t.kind === 'bed');
      const at =
        beds.find((t) => t.id === id) ?? (me && beds.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0]);
      if (at) this.ctrl?.workAt(at.x, at.z, key.startsWith('farming.water') ? 'watering' : 'gardening');
      this.atWork = true;
      const res = await session.perform(key);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
    }
  }

  /** On a building site: an hour or two of work, or a word with whoever does it. */
  private async runBuild(key: string, id: string): Promise<void> {
    const { ctrl } = this;
    const game = session.game;
    if (!game || !ctrl || this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      this.record();
      const how = workMotion(game, key);
      const at = this.reach.find((i) => i.target === id);
      if (how && at) {
        this.caring = null;
        ctrl.workAt(at.x, at.z, how);
        this.atWork = true;
      }
      const res = await session.perform(key);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
    }
  }

  /** Climb it or come down where that is all there is to do; otherwise, everything that can be done with it. */
  private atTree(i: Interactable): void {
    const game = session.game;
    if (i.verb === 'Climb down') return this.ctrl?.climbBy(-Infinity);
    this.care(i.target!);
    const only = this.caring?.choices;
    if (game && i.verb === 'Climb it' && only?.length === 1 && !only[0]!.reason && !this.everything) void this.cutWood(only[0]!.key);
  }

  /** At a tree or a log, with whatever tool it is done with. */
  private async cutWood(key: string): Promise<void> {
    const { ctrl } = this;
    if (key === CLIMB.up || key === CLIMB.down) {
      this.caring = null;
      return ctrl?.climbBy(key === CLIMB.up ? 1.2 : -Infinity);
    }
    // Hand over hand, where there is a trunk to do it on.
    if (key.startsWith('timber.climb') && ctrl && !this.everything) {
      this.caring = null;
      if (ctrl.climbTree(key.split('|')[2]!)) ctrl.climbBy(1.2);
      else this.notice = 'You can’t get at the trunk from here.';
      return;
    }
    const game = session.game;
    if (!game || this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      this.record();
      const me = this.ctrl?.getPlayer();
      const at = this.reach.find((i) => i.id === this.caring?.id || i.target === this.caring?.id || `logs:${i.target}` === this.caring?.id);
      const job = key.includes('.split') ? 'split' : /limb|prune/.test(key) ? 'limb' : /buck|planks/.test(key) ? 'saw' : 'fell';
      const by = toolFor(game, game.player.id, job)?.tool;
      // Out of the way while they work; what comes next is offered when they are done.
      this.caring = null;
      if (me)
        this.ctrl?.workAt(
          at?.x ?? me.x + Math.sin(me.yawRad),
          at?.z ?? me.z + Math.cos(me.yawRad),
          /\.(plant|pick|make)\b/.test(key) ? 'gardening' : by === 'axe' ? 'chopping' : by === 'chainsaw' ? 'chainsawing' : 'sawing',
        );
      this.atWork = true;
      const res = await session.perform(key);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
      const tree = this.ctrl?.inTree;
      if (res.ok && tree) this.testHold(this.ctrl!, tree);
    } finally {
      this.busy = false;
    }
  }

  /** Pet, feed, brush and so on. */
  async tendAnimal(key: string, id: string): Promise<void> {
    if (!session.game || this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      this.record();
      if (/\.(pet|feed|brush|gather|adopt|hitch|unhitch)\b/.test(key)) this.ctrl?.tendTo(id);
      else if (key.startsWith('animals.fetch')) this.ctrl?.throwStick(id);
      const res = await session.perform(key);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
    }
  }

  /** Reach up and light a street lamp. */
  private async light(i: Interactable): Promise<void> {
    if (!session.game || this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      this.ctrl?.noteBeside(i.beside!);
      this.record();
      const o = session.game.options(session.game.player.id, { action: i.target! })[0];
      const res = o?.enabled ? await session.perform(o.key) : { ok: false, reason: o?.reason };
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
    }
  }

  async sweepShards(): Promise<void> {
    const game = session.game;
    if (!game || this.busy) return;
    this.busy = true;
    try {
      this.record();
      const res = await session.perform('core-life.sweep-shards||');
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
      this.ctrl?.syncFromGame(false);
    } finally {
      this.busy = false;
    }
  }

  async pickUp(pileId: string): Promise<void> {
    const game = session.game;
    if (!game || this.busy) return;
    this.busy = true;
    try {
      this.record();
      const keys = game
        .options(game.player.id, { action: 'core-life.pick-up' })
        .map((o) => o.key)
        .filter((k) => k.startsWith(`core-life.pick-up||${pileId}:`));
      if (!keys.length) this.notice = "You can't reach that from here.";
      for (const key of keys) {
        const res = await session.perform(key);
        if (!res.ok) {
          this.notice = res.reason ?? 'That did not work.';
          break;
        }
      }
    } finally {
      this.busy = false;
    }
  }

  ride(choice: RideChoice): void {
    if (choice.reason) {
      this.notice = choice.reason;
      return;
    }
    const { ctrl } = this;
    // With a cart behind it, getting on is getting on that.
    const horse = choice.spec.animal
      ? (ctrl?.getLooseThings().find((t) => t.spec?.animal === choice.spec.animal) ?? ctrl?.animalSpot(choice.spec.animal))
      : null;
    session.mutate((game) => {
      if (!ctrl?.mount(choice.spec, choice.thing ?? horse ?? undefined)) return;
      if (choice.uid?.startsWith(PUBLIC_BOAT)) {
        const taken = takeBoat(game, game.player.id, choice.uid.slice(PUBLIC_BOAT.length));
        if (taken) this.notice = taken;
      } else if (choice.uid?.startsWith(CARGO_PREFIX)) takeCargoVehicle(game, game.player.id, choice.uid.slice(CARGO_PREFIX.length));
      else if (choice.uid?.startsWith(ROVER_PREFIX)) takeRover(game, game.player.id, choice.uid.slice(ROVER_PREFIX.length));
      else if (choice.uid) takeVehicle(game, game.player.id, choice.uid);
      if (choice.spec.animal) takeMount(game, game.player.id, choice.spec.animal);
      this.caring = null;
      recordWorldPosition(game);
      this.notice = choice.spec.air
        ? 'You climb in. Sit down at the controls to take her up.'
        : choice.spec.deck && !choice.spec.deck.low && !choice.spec.deck.team && !choice.spec.deck.cab && !choice.spec.deck.afoot
          ? 'You step aboard. The wheel is yours to take.'
          : `${choice.spec.label}: steer with the movement keys.`;
    });
  }

  /** The wheel, or the way off. */
  /** A guest goes where their pilot does; and nobody stays out there with nothing round them. */
  private keepTogether(ctrl: WorldController, game: Game): void {
    const pilot = pilotOf(ctrl);
    const me = game.player.id;
    if (pilot && game.world.characters[pilot] && leftBehind(game.world, me, pilot))
      session.mutate((g) => {
        goAlong(g, me, pilot);
        ctrl.goAlong();
        recordWorldPosition(g);
      });
    else if (ctrl.lostInSpace) session.mutate((g) => bringBack(g, g.player.id));
  }
  private toSpace(): void {
    session.mutate((g) => {
      const no = leaveForSpace(g, g.player.id);
      if (no) this.notice = no;
      else {
        this.ctrl?.enterSpace();
        recordWorldPosition(g);
        this.notice = 'She keeps going the way she was going. Push the other way to stop, or hold still.';
      }
    });
  }
  private fromSpace(): void {
    session.mutate((g) => {
      const port = comeDown(g, g.player.id);
      if (!port) return;
      this.ctrl?.leaveSpace(port);
      recordWorldPosition(g);
      this.notice = `${port.label} is below you. Hold C to come down.`;
    });
  }
  private async onCourse(key: string): Promise<void> {
    if (this.busy || session.timedActivity) return;
    this.busy = true;
    try {
      this.record();
      const res = await session.perform(key);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
    }
  }
  private onDeck(id: string, whose?: string): void {
    const { ctrl } = this;
    if (id === 'deck:space') return this.toSpace();
    if (id === 'deck:down') return this.fromSpace();
    if (id === 'deck:wait' || id.startsWith('deck:course')) return void this.onCourse(whose!);
    if (id.startsWith('deck:transit:') && whose) {
      const v = ctrl?.getTransitVehicles().find((q) => q.id === whose);
      if (!v) return;
      if (v.fare > 0 && session.game) {
        const balance = session.game.stat(session.game.player.id, 'money');
        if (balance < v.fare) {
          this.notice = `Need $${v.fare} fare to board ${v.label}.`;
          return;
        }
      }
      if (ctrl?.boardTransit(whose)) {
        if (v.fare > 0 && session.game) {
          session.mutate((game) => {
            game.emit('money.move', {
              who: game.player.id,
              deltas: { money: -v.fare },
              with: `${v.label} (${v.route})`,
              category: 'travel',
            });
            recordWorldPosition(game);
          });
        }
        this.notice = `You board the ${v.label} (${v.route}).`;
      }
      return;
    }
    if (whose) {
      if (ctrl?.joinRide(whose)) this.notice = 'You step aboard as a guest.';
      return;
    }
    if (id === 'deck:ashore') return this.getOff();
    if (id === 'deck:helm') {
      ctrl?.takeHelm();
      const kind = ctrl?.getRide()?.spec.air?.kind;
      this.notice = !kind
        ? 'You take the wheel: steer with the movement keys.'
        : ctrl!.space
          ? 'You have her. Every push lasts until the next one; Shift holds her still.'
          : ctrl!.airborne
            ? 'You have her. Space climbs, C sinks.'
            : kind === 'plane'
              ? 'Hold Space to run up and lift off. C brakes on the ground, and sinks in the air.'
              : 'Hold Space to lift off, and C to come down.';
    } else {
      ctrl?.leaveHelm();
      if (ctrl?.getRide()?.spec.deck?.low) {
        this.notice = ctrl.getDeck() ? 'You climb over to the next seat.' : 'Not while it is moving. Stop first.';
        return session.mutate((game) => recordWorldPosition(game));
      }
      if (ctrl?.getRide()?.spec.deck?.cab) {
        this.notice = ctrl.getDeck() ? 'You climb out onto the back.' : 'Not while it is moving. Stop first.';
        return session.mutate((game) => recordWorldPosition(game));
      }
      this.notice = ctrl?.cruising
        ? ctrl.space
          ? 'She drifts on. Walk about as you like.'
          : 'She holds her course. Walk about as you like.'
        : ctrl?.airborne
          ? ctrl.space
            ? 'She keeps still. Walk about as you like.'
            : 'She hovers where she is. Walk about as you like.'
          : ctrl?.getRide()?.spec.air
            ? 'You leave the controls.'
            : 'You let go of the wheel.';
    }
    session.mutate((game) => recordWorldPosition(game));
  }
  setCruise(on: boolean): void {
    this.ctrl?.setCruise(on);
  }

  /** What they have in their hands. */
  readonly hands = new HandsState((text) => (this.notice = text));
  /** The furniture they have hold of, and what can be done with it. */
  holding = $state.raw<HoldNow | null>(null);
  private heldAt = 0;
  private lookAtHold(ctrl: WorldController): void {
    if (!ctrl.getPushing().hold) {
      if (this.holding) this.holding = null;
      return;
    }
    // Who stands by, and how strong they are together, changes slowly.
    const now = performance.now();
    if (this.holding && now - this.heldAt < 200) return;
    this.heldAt = now;
    const { game } = session;
    const held = ctrl.getHolding();
    const known = (id: string) => !!game?.rel(game.player.id, id).flags.knowsName;
    const next = held && { ...held, ask: held.ask.map((a) => ({ ...a, tag: shortActorLabel(a.name, known(a.id)) })) };
    if (JSON.stringify(next) !== JSON.stringify(this.holding)) this.holding = next;
  }
  /** Keys that are about what they hold just now, and not about menus. */
  private claimKeys(): void {
    const keys = this.holding ? ['f', 'escape'] : this.hands.keys;
    if (keys.join() !== ui.handKeys.join()) ui.handKeys = keys;
  }
  private grabPiece(): void {
    const { ctrl } = this;
    if (!ctrl) return;
    // That takes both hands.
    if (this.hands.now) this.hands.stow();
    if (ctrl.pieceInReach()?.fallen) {
      this.notice = ctrl.standUpPiece();
      return;
    }
    this.notice = ctrl.grabPiece() ? null : 'It’s out of reach.';
    this.heldAt = 0;
    this.lookAtHold(ctrl);
    // At once, for the next key may come before the next picture.
    this.claimKeys();
  }
  letGoPiece(): void {
    const pushing = this.ctrl?.getPushing();
    if (!pushing) return;
    pushing.turning = 0;
    pushing.letGo();
    this.holding = null;
    ui.handKeys = [];
  }
  liftPiece(): void {
    if (!this.ctrl) return;
    this.notice = this.ctrl.liftPiece();
    this.heldAt = 0;
  }
  /** Away from them and over, or up and away when they carry it: held down, the throw gets harder. */
  pushOverPiece(): void {
    this.notice = this.ctrl?.pushOverPiece() ?? null;
    this.heldAt = 0;
  }
  /** Of the stage that is showing: the line of sight through a spot on the screen. */
  sight: ((at: { clientX: number; clientY: number }) => Ray | null) | null = null;
  private aimedFrom: { x: number; y: number } | null = null;
  /** While they wind up for a throw, it goes where the pointer is, as soon as that has moved a little. On a phone the
   *  finger on the button is that pointer: pull it to where the thing should land. */
  pointAt(e: PointerEvent): void {
    const { ctrl } = this;
    if (!ctrl?.aiming) {
      this.aimedFrom = null;
      return;
    }
    const from = (this.aimedFrom ??= { x: e.clientX, y: e.clientY });
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < AIMS_PX) return;
    const ray = this.sight?.(e);
    if (ray) ctrl.aimAt(ray);
  }
  windUpPiece(): void {
    this.notice = this.ctrl?.windUpPiece() ?? null;
    this.heldAt = 0;
  }
  throwPiece(): void {
    if (this.ctrl?.getPushing().aiming) this.ctrl.throwPiece();
    this.heldAt = 0;
  }
  calmPiece(): void {
    this.ctrl?.getPushing().calmDown();
    this.heldAt = 0;
  }
  turnPiece(way: -1 | 0 | 1): void {
    const pushing = this.ctrl?.getPushing();
    if (pushing) pushing.turning = way;
  }
  askToHelp(id: string): void {
    this.notice = this.ctrl?.askToHelp(id) ? null : 'There is no room for them to take hold of it.';
    this.heldAt = 0;
  }
  /** G takes hold and lets go. While they hold something: F lifts it, Q and R turn it, Z pushes it over or throws it. */
  private pressHold(e: KeyboardEvent, k: string): boolean {
    if (!this.ctrl || this.tense) return false;
    const held = !!this.ctrl.getPushing().hold;
    if (!held && (k !== 'g' || !this.reach.some((i) => i.id === 'shove:piece'))) return false;
    if (!['g', 'e', 'f', 'q', 'r', 'z', 'escape'].includes(k)) return false;
    e.preventDefault();
    if (k === 'q' || k === 'r') this.turnPiece(k === 'q' ? 1 : -1);
    else if (e.repeat) return true;
    else if (k === 'f') this.liftPiece();
    else if (k === 'z') this.ctrl.getPushing().hold?.lift === 'all' ? this.windUpPiece() : this.pushOverPiece();
    else if (k === 'escape' && this.ctrl.getPushing().aiming) this.calmPiece();
    else if (held) this.letGoPiece();
    else this.grabPiece();
    return true;
  }

  private pressHands(e: KeyboardEvent, k: string): boolean {
    if (!this.ctrl || this.tense || this.holding || this.magic || this.angling.view) return false;
    const was = this.hands.press(e, k, this.reach.find((i) => i.kind === 'item')?.target);
    if (was) this.claimKeys();
    return was;
  }

  /** Hands on a cart or a car, or something hitched up behind one's own. */
  private atWheels(i: Interactable): void {
    const ctrl = this.ctrl;
    const shoving = ctrl?.getShoving();
    if (!ctrl || !shoving) return;
    if (i.target === 'piece') {
      this.grabPiece();
    } else if (i.target === 'on')
      this.notice = ctrl.takeHold() ? 'You lean into it. Walk to push or pull, and steer it as you go.' : 'It won’t budge for you.';
    else if (i.target === 'hitch')
      this.notice = ctrl.hitchUp() ? `${i.label} hitched up. It comes along behind you.` : 'There isn’t room to line it up.';
    else if (i.target === 'unhitch') {
      shoving.unhitch();
      this.notice = 'Unhitched. It stays where it is.';
    } else {
      shoving.letGo();
      this.notice = null;
    }
    session.version++;
  }

  getOff(): void {
    session.mutate((game) => {
      if (!this.ctrl?.dismount()) return;
      recordWorldPosition(game);
    });
  }

  /** Save where we are: before a menu opens, and when the view goes away. */
  record(): void {
    if (!session.game) return;
    settlePushing(session.game);
    recordWorldPosition(session.game);
  }
}
