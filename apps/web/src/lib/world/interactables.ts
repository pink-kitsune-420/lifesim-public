import {
  forceOf,
  cutIn,
  discoveredLandmarksOf,
  diveOf,
  gasLeakIn,
  indoorClimate,
  isGasShutOff,
  isStopcockOff,
  lateralBackedAt,
  lateralToken,
  searchedSunken,
  sewerId,
  sewersFull,
  stopcockToken,
  animalCondition,
  animalFeeling,
  animalNeeds,
  animalsOf,
  atHome,
  boardItem,
  boutOf,
  brawlOf,
  deckItem,
  doorClosed,
  needsEquipment,
  partnersHere,
  rideFare,
  swimOf,
  thingsToPutOn,
  roomsOfPlace,
  flightTime,
  droneOf,
  inItsReach,
  portsOf,
  spaceLeft,
  spaceOf,
  STRAW,
  STREET,
  chosenStyle,
  foeName,
  practiceStyle,
  styleById,
  styleTrouble,
  couldFace,
  fallenOf,
  foesHere,
  isLost,
  lessonsHere,
  type Surface,
  unfitToFight,
  noFetching,
  waterToken,
  worldMapChunkDb,
  lineOf,
  ROD,
  waterId,
  grownBack,
  soilToken,
  spotId,
  lampsByHand,
  lampToken,
  TREE_KINDS,
  isWholeTree,
  cargoContainerId,
  cargoDef,
  cargoOf,
  cargoWeightKg,
  containerContents,
  VEHICLE_BLUEPRINTS,
  VEHICLE_MODS,
  vehicleHealthPct,
  vehiclesOf,
  wreckSays,
  calledBy,
  canHarvestHydroponics,
  canEditWorldTarget,
  colonyPantryOf,
  groundAt,
  inferMaterialForKind,
  patchId,
  picked,
  plantToken,
  recipesForFacility,
  repairRequirementsFor,
  externalInteractablesOf,
  furnitureInPlace,
  sanitationToken,
  sandboxRulesOf,
  shoringStatusAt,
  strataAt,
  structureDamageMapOf,
  structureIntegrityAt,
  terrainDeltaAt,
  terrainDeltasOf,
  TREATMENT_STAGES,
  unsureOf,
  worldToTerrainCell,
  heldOf,
  type DamageTargetKind,
} from '@lifesim/bundled';
import { heldReach } from './held-here';
import { canShift } from './shove';
import { formatMoney, type Game, type Place, owns } from '@lifesim/engine';
import { reachTo } from './surfaces';
import { castSpot, type CastSpot } from './angling';
import { onDeckToWorld, takesGuests, worldToDeck } from './decks';
import type { ActivityStation } from './activity-stations';
import type { OutdoorDoor } from './open-world';
import { hasTool } from './hand-tools';
import { boughsOf } from './boughs';
import { housesAbout, inYard } from './house-site';
import type { LadderSpec } from './house-climb';
import type { GasValveSpot } from './gas-scene';
import type { PoleSpec } from './line-climb';
import type { PlumbingSpot, StreetManhole } from './water-scene';
import { grownParts, TREE_VERB, treeNear, treeSays } from './cut-trees';
import { bedSays, bedWants, plotAhead, savedBed } from './growing';
import { PUBLIC_BOAT, rideBlocked } from './street-things';
import type { RideSpec } from './vehicles';
import { REACH_M } from './open-space';
import { SEARCH_M, type WorldController } from './world-controller';
import type { WorldPortal } from './world-interfaces';

/** What there is to practise on, as a sign would have it. */
const STRAW_NAMES: Record<string, string> = { 'the straw man': 'Straw man', 'the target': 'Target' };

/** Something the player can do right here. Every view offers this same list, whatever it draws. */
export interface Interactable {
  id: string;
  kind:
    | 'door'
    | 'way'
    | 'held'
    | 'hatch'
    | 'station'
    | 'person'
    | 'vehicle'
    | 'item'
    | 'shards'
    | 'seat'
    | 'surface'
    | 'animal'
    | 'spar'
    | 'foe'
    | 'teach'
    | 'water'
    | 'bed'
    | 'fish'
    | 'sunken'
    | 'landmark'
    | 'civic'
    | 'hazard'
    | 'industry'
    | 'workshop'
    | 'sanitation'
    | 'gathering'
    | 'business'
    | 'justice'
    | 'ceremony'
    | 'barn'
    | 'caravan'
    | 'rail'
    | 'external'
    | 'door-toggle'
    | 'isru'
    | 'hydro'
    | 'deck'
    | 'drone'
    | 'tree'
    | 'plant'
    | 'plot'
    | 'lamp'
    | 'house'
    | 'ladder'
    | 'pole'
    | 'gas-valve'
    | 'manhole'
    | 'plumbing'
    | 'land'
    | 'structure'
    | 'well'
    | 'adrift'
    | 'shove';
  label: string;
  detail?: string;
  /** What the button says. */
  verb: string;
  x: number;
  z: number;
  /** Why it can't be used, or null. */
  blocked: string | null;
  /** The person, vehicle, pile or place it is about. */
  target?: string;
  ladder?: LadderSpec;
  pole?: PoleSpec;
  gasValve?: GasValveSpot;
  manhole?: StreetManhole & { district: string };
  plumbing?: PlumbingSpot;
  spanId?: string;
  station?: ActivityStation;
  portal?: WorldPortal;
  spec?: RideSpec;
  surface?: Surface;
  /** Where a line would land. */
  cast?: CastSpot;
  /** What the game is told is within arm's reach. */
  beside?: string[];
  /** Something else to do about it than what the button says. */
  more?: string;
  /** Something that has to be held down, so that nobody does it by mistake. */
  hold?: string;
}

/** What a game table still needs, matching the rules of the Actions menu. */
export function stationBlocked(game: Game, st: ActivityStation): string | null {
  const gear = st.kind === 'chess' || st.kind === 'checkers' ? boardItem : st.kind === 'poker' || st.kind === 'solitaire' ? deckItem : null;
  if (gear && atHome(game)) {
    const ok = needsEquipment(game, gear);
    return ok === true ? null : ok;
  }
  const place = game.world.places[game.player.location];
  return place?.hours && !game.isOpen(place) ? 'Closed right now.' : null;
}

/** The cave or sewer behind a way in that nobody has been through yet. */
export function caveBehind(game: Game, door: Pick<OutdoorDoor, 'placeId'>): Place | null {
  return worldMapChunkDb.wildPlace(game.world, door.placeId);
}

export function describeDoor(game: Game, door: OutdoorDoor, ctrl: WorldController): Interactable | null {
  const place = game.world.places[door.placeId] ?? caveBehind(game, door);
  if (!place) return null;
  const high = ctrl.flying || ctrl.getPlayer().y - ctrl.groundAt(ctrl.getPlayer().x, ctrl.getPlayer().z) > 1;
  const label = door.wild && game.world.places[door.placeId] ? place.name : door.label;
  const base = {
    id: `door:${door.placeId}`,
    kind: 'door' as const,
    label,
    verb: place.tags.includes('sewer') ? 'Climb down' : 'Enter',
    x: door.x,
    z: door.z,
    target: door.placeId,
  };
  if (ctrl.weightless) return { ...base, label: 'The lock', detail: 'Go back inside', blocked: null };
  if (high && !door.openAir) return { ...base, detail: 'Come down first.', blocked: 'Come down first.' };
  if (place.tags.includes('sewer')) {
    const full = sewersFull(game.world, place.district);
    if (full) return { ...base, detail: full, blocked: full };
  }
  if (ctrl.isOutside && ctrl.getOpenWorld().houseAt(ctrl.getPlayer().x, ctrl.getPlayer().z, ctrl.getPlayer().y)?.placeId === door.placeId) {
    return null;
  }
  if (door.placeId === game.player.location) return roomsOfPlace(place).length ? { ...base, detail: 'Go back inside', blocked: null } : null;
  if (!place.public && !owns(place, game.player.id)) return { ...base, detail: "You can't go in here.", blocked: "You can't go in here." };
  const closed = doorClosed(game, game.player.id, place);
  const ride = ctrl.getRide();
  const fare = ride ? rideFare(game, game.player.id, ride.spec.mode, ctrl.legSoFar(ride.spec.mode)) : 0;
  return { ...base, detail: closed ?? (fare > 0 ? `${ride!.spec.label} so far: ${formatMoney(fare)}` : 'Open'), blocked: closed };
}

/** A line to cast from here; and, where you choose instead of playing it, what to do about the fish on it. */
function fishingHere(game: Game, ctrl: WorldController, everything: boolean): Interactable[] {
  const me = ctrl.getPlayer();
  const who = game.player.id;
  if (!game.content.customRegistry('fish') || !game.has(who, ROD) || ctrl.swimming || ctrl.angling) return [];
  const line = lineOf(game, who);
  if (line && everything) {
    const label = game.options(who).filter((o) => /^fishing\.(strike|pull|let-go)$/.test(o.actionId));
    return label.map((o, i) => ({
      id: `fish:${o.key}`,
      kind: 'fish' as const,
      label: 'The line',
      detail: o.description,
      verb: o.label,
      // In the order the game gives them.
      x: me.x + i * 0.01,
      z: me.z,
      blocked: o.enabled ? null : (o.reason ?? 'Not now.'),
      target: o.key,
    }));
  }
  if (line || (!everything && !ctrl.getRide() && (ctrl.aloft || me.posture !== 'stand'))) return [];
  const open = ctrl.getOpenWorld();
  // Where you choose, you walk to the water first if it is out of reach from here.
  const here = castSpot(open, me);
  const shore = everything && !here ? open.waterNear(me.x, me.z, 'swim', 30) : null;
  const cast = here ?? (shore && castSpot(open, { ...me, ...shore }));
  if (!cast) return [];
  const water = { sea: 'The sea', lake: 'The lake', river: 'The river' }[cast.kind];
  const detail = `About ${cast.depth < 1.5 ? 'a metre' : `${Math.round(cast.depth)} metres`} deep`;
  const [x, z] = everything ? (shore ? [shore.x, shore.z] : [me.x, me.z]) : [me.x + Math.sin(me.yawRad) * 1.2, me.z + Math.cos(me.yawRad) * 1.2];
  return [
    {
      id: 'fish:cast',
      kind: 'fish',
      label: water,
      detail,
      verb: 'Fish',
      x,
      z,
      blocked: null,
      target: 'fishing.cast||',
      cast,
      beside: [waterId(cast)],
    },
  ];
}

/** Metres from somebody to the side of a long thing lying any way round. */
const wreckOf = (game: Game, uid: string): string | null => {
  const v = vehiclesOf(game, game.player.id).find((q) => q.uid === uid);
  return v?.broken ? wreckSays(game, v) : null;
};
/** A tree to cut or go on with, and open ground for a sapling. */
function treesAbout(game: Game, ctrl: WorldController, reach: number): Interactable[] {
  if (!game.content.isLoaded('timber')) return [];
  const me = ctrl.getPlayer();
  // Busy with one already.
  if (me.posture !== 'stand' || hasTool(me.motion)) return [];
  const open = ctrl.getOpenWorld();
  const has = (tag: string) => Object.entries(game.player.inventory).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.includes(tag));
  const sapling = has('sapling');
  const tooled = has('tool:axe') || has('tool:saw');
  const up = ctrl.inTree;
  if (up) {
    const [x, z] = up.id.split(':').map((v) => Number(v) / 10) as [number, number];
    const t = treeNear(game, open, { x, z }, 0.5, true);
    if (!t) return [];
    const near = boughsOf(grownParts(game, open, t)).some((b) => !((t.cut?.lost ?? 0) & (1 << b.n)) && b.y > up.up - 0.2 && b.y < up.up + 2);
    const saws = tooled && near;
    return [
      {
        id: `tree:${t.id}`,
        kind: 'tree',
        label: TREE_KINDS[t.kind]!.label,
        detail: `${Math.max(1, Math.round(up.up))} m up${up.up >= up.top - 0.05 ? ', as high as it will hold you' : ''}`,
        verb: saws ? 'Cut a bough' : 'Climb down',
        x: t.x,
        z: t.z,
        blocked: null,
        target: `tree:${t.id}`,
        beside: [t.token],
      },
    ];
  }
  // Without a tool there is only climbing it, and for that you go up to it.
  const t = treeNear(game, open, me, tooled || reach > 5 ? reach : Math.min(reach, 0.95), tooled);
  const out: Interactable[] = [];
  // Not while it is still on its way down.
  if (t && ctrl.isFalling(t.id)) return [];
  const stump = t?.cut?.stage === 'stump' && grownBack(game.world, t.cut) === null;
  const whole = !!t && isWholeTree(game.world, t);
  if (t && (!stump || sapling) && (tooled || !whole || t.h >= 3.4)) {
    const [, , , , , clear, , hits] = t.token.split(':');
    const bare = clear !== '0' || !!hits;
    out.push({
      id: `tree:${t.id}`,
      kind: 'tree',
      label: TREE_KINDS[t.kind]!.label,
      detail: treeSays(t, bare),
      verb: (t.cut && (stump || t.cut.stage !== 'stump') && TREE_VERB[t.cut.stage]) || (whole && !tooled ? 'Climb it' : 'Cut or climb'),
      x: t.x,
      z: t.z,
      blocked: null,
      target: `tree:${t.id}`,
      beside: [t.token],
    });
  } else if (sapling) {
    // A step ahead, where there is nothing yet.
    const at = { x: me.x + Math.sin(me.yawRad) * 1.1, z: me.z + Math.cos(me.yawRad) * 1.1 };
    if (!open.chunkAt(at.x, at.z).town && !open.inUse(at.x, at.z, 0.9) && !open.isVoid(at.x, at.z))
      out.push({
        id: 'soil',
        kind: 'tree',
        label: 'Open ground',
        verb: 'Plant a sapling',
        ...at,
        blocked: null,
        target: 'soil',
        beside: [soilToken(at.x, at.z)],
      });
  }
  return out;
}

/** A street lamp that nobody has lit yet, for whoever may light it. */
function lampAbout(game: Game, ctrl: WorldController, reach: number): Interactable[] {
  const me = ctrl.getPlayer();
  if (me.posture !== 'stand' || ctrl.swimming || ctrl.aloft || ctrl.getRide()) return [];
  const open = ctrl.getOpenWorld();
  const off = (o: { x: number; z: number }) => Math.hypot(o.x - me.x, o.z - me.z);
  const best = open
    .near(me.x, me.z, reach + 1)
    .flatMap((c) => (c.district && lampsByHand(game.world, c.district) ? c.objects.map((o) => ({ o, c })) : []))
    .filter(({ o }) => o.kind === 'street-lamp' && o.unlit && off(o) <= reach)
    .sort((a, b) => off(a.o) - off(b.o))[0];
  if (!best) return [];
  const { o, c } = best;
  const beside = [lampToken(c.district!, o.x, o.z, c.objects.filter((q) => q.kind === 'street-lamp').length)];
  const hour = (game.world.time % 1440) / 60;
  if (hour > 6 && hour < 17.5) return [];
  return [
    { id: `lamp:${spotId(o.x, o.z)}`, kind: 'lamp', label: 'Street lamp', detail: 'Not lit', verb: 'Light it', x: o.x, z: o.z, blocked: null, target: 'work.light-lamp', beside },
  ]; // prettier-ignore
}

const DRAWN: Record<string, { label: string; by: string; reach: number }> = {
  well: { label: 'Well', by: 'well', reach: 0 },
  'hand-pump': { label: 'Hand pump', by: 'pump', reach: 0.5 },
  'water-tanker': { label: 'Water tanker', by: 'tanker', reach: 0 },
};
/** Somewhere to draw water. */
function waterAbout(game: Game, ctrl: WorldController, reach: number): Interactable[] {
  const me = ctrl.getPlayer();
  if (!game.content.isLoaded('water') || me.posture !== 'stand' || hasTool(me.motion) || ctrl.swimming || ctrl.aloft || ctrl.getRide()) return [];
  const best = ctrl
    .getOpenWorld()
    .near(me.x, me.z, reach + 5)
    .flatMap((c) => (c.district ? c.objects.flatMap((o) => (DRAWN[o.kind] && offBed(o, me) <= reach + DRAWN[o.kind]!.reach ? [{ o, c }] : [])) : []))
    .sort((a, b) => offBed(a.o, me) - offBed(b.o, me))[0];
  if (!best) return [];
  const { o, c } = best;
  const { label, by } = DRAWN[o.kind]!;
  const blocked = noFetching(game, game.player.id, c.district!);
  return [
    {
      id: `well:${spotId(o.x, o.z)}`,
      kind: 'well',
      label,
      detail: blocked ? 'For a drink' : 'Fill your buckets and carry them home',
      verb: blocked ? 'Drink' : 'Fetch water',
      x: o.x,
      z: o.z,
      blocked: null,
      target: blocked ? 'water.sip' : 'water.fetch',
      beside: [waterToken(by, c.district!)],
    },
  ];
}

/** Wild plants to pick, nearest first, and room for a bed of your own. */
function plantsAbout(game: Game, ctrl: WorldController, everything: boolean): Interactable[] {
  const me = ctrl.getPlayer();
  if (me.posture !== 'stand' || hasTool(me.motion) || ctrl.swimming || ctrl.aloft || ctrl.getRide()) return [];
  const open = ctrl.getOpenWorld();
  const out: Interactable[] = [];
  const who = game.player.id;
  if (game.content.isLoaded('foraging')) {
    const reach = everything ? 9 : 1.05;
    const seen = new Set<string>();
    const near = open
      .near(me.x, me.z, reach + 1)
      .flatMap((c) => c.objects)
      // What the town planted is only there to look at.
      .filter((o) => o.plant && !(o.plant.planted && o.habitat === 'town') && offBed(o, me) <= reach)
      .sort((a, b) => offBed(a, me) - offBed(b, me));
    for (const o of near) {
      const plant = o.plant!;
      if (seen.has(plant.id) || seen.size >= (everything ? 4 : 1)) continue;
      seen.add(plant.id);
      const id = patchId(o.x, o.z);
      const was = picked(game.world)[id];
      const called = calledBy(game, who, plant);
      const taken = was?.kind === plant.id;
      const [x, z] = [Math.round(o.x * 10), Math.round(o.z * 10)];
      out.push({
        id: `wild:${x}:${z}`,
        kind: 'plant',
        label: called[0]!.toUpperCase() + called.slice(1),
        ...(taken ? { detail: was!.all ? 'Picked bare' : 'Picked over' } : {}),
        // What you know to be poisonous is only there to be looked at.
        verb: taken || (plant.poison && !unsureOf(game, who, plant)) ? 'Look' : plant.bush ? 'Pick from' : 'Pick',
        x: o.x,
        z: o.z,
        blocked: null,
        target: `wild:${x}:${z}`,
        beside: [plantToken(plant.id, o.x, o.z, o.habitat!)],
      });
    }
  }
  const has = (tag: string) => Object.entries(game.player.inventory).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.includes(tag));
  const boards = has('garden');
  if (game.content.isLoaded('farming') && (boards || has('tool:digging')) && !inYard(game, me)) {
    const beds = ctrl.getLooseThings().filter((t) => t.kind === 'bed');
    const plot = plotAhead(game, open, me, beds);
    if (plot && (boards || plot.token.includes(':soft')))
      out.push({
        id: 'plot',
        kind: 'plot',
        label: 'Open ground',
        verb: 'Make a bed',
        x: plot.x,
        z: plot.z,
        blocked: null,
        target: 'plot',
        beside: [plot.token],
      });
  }
  return out;
}

/** Digging, grading, filling, and tunnel shoring prompts when outdoors with a digging tool, near edits, or in sandbox mode. */
function terrainAbout(game: Game, ctrl: WorldController): Interactable[] {
  const me = ctrl.getPlayer();
  if (me.posture !== 'stand' || hasTool(me.motion) || ctrl.swimming || ctrl.aloft || ctrl.getRide()) return [];
  const hasDigTool = Object.entries(game.player.inventory).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.includes('tool:digging'));
  const hasEdits = !!terrainDeltasOf(game.world);
  const sandbox = !!game.player.flags.sandbox;
  if (!hasDigTool && !hasEdits && !sandbox) return [];

  const open = ctrl.getOpenWorld();
  const tx = me.x + Math.sin(me.yawRad) * 1.3;
  const tz = me.z + Math.cos(me.yawRad) * 1.3;
  if (open.overWater(tx, tz) || open.houseAt(tx, tz, me.y)) return [];

  const ug = ctrl.getUndergroundState();
  const cell = worldToTerrainCell(tx, tz);
  const surfDelta = terrainDeltaAt(game.world, cell.cx, cell.cy, cell.gx, cell.gz, 0);
  if (!hasDigTool && !sandbox && !ug && !surfDelta) return [];

  if (ug && (ug.layer < 0 || ug.depthM >= 2.2)) {
    const layer = ug.layer < 0 ? ug.layer : -1;
    const status = shoringStatusAt(game.world, cell.cx, cell.cy, cell.gx, cell.gz, layer);
    return [
      {
        id: `terrain:tunnel:${cell.cx}:${cell.cy}:${cell.gx}:${cell.gz}:${layer}`,
        kind: 'land',
        label: layer < 0 ? `Tunnel (L${layer})` : 'Shaft face',
        detail: !status.stable && !status.shored ? 'Unshored span — shore recommended' : `Layer ${layer} · ~${Math.abs(layer) * 3} m deep`,
        verb: 'Dig tunnel',
        x: tx,
        z: tz,
        blocked: hasDigTool || sandbox ? null : 'You need a spade to dig.',
        target: `terrain:dig:${layer}:${tx.toFixed(2)}:${tz.toFixed(2)}`,
        more: status.shored ? 'Fill' : 'Shore',
      },
    ];
  }

  const depthM = surfDelta ? Math.abs(surfDelta.depthMm) / 1000 : 0;
  const nextStratum = strataAt(game.world, cell.cx, cell.cy, cell.gx, cell.gz, depthM + 0.3);
  return [
    {
      id: `terrain:surface:${cell.cx}:${cell.cy}:${cell.gx}:${cell.gz}`,
      kind: 'land',
      label: surfDelta ? (surfDelta.depthMm < 0 ? `Excavation (${depthM.toFixed(1)} m)` : 'Graded earth') : 'Ground',
      detail: surfDelta?.paved ? 'Paved surface' : `Next stratum: ${nextStratum.material}`,
      verb: 'Dig ground',
      x: tx,
      z: tz,
      blocked: hasDigTool || sandbox ? null : 'You need a spade to dig.',
      target: `terrain:dig:0:${tx.toFixed(2)}:${tz.toFixed(2)}`,
      more: surfDelta ? 'Fill' : 'Grade',
    },
  ];
}

const BREAKABLE_KIND_MAP: Record<string, { targetKind: DamageTargetKind; label: string; isUtility?: boolean }> = {
  'street-lamp': { targetKind: 'street-lamp', label: 'Street lamp', isUtility: true },
  'power-pole': { targetKind: 'utility-pole', label: 'Power pole', isUtility: true },
  'telegraph-pole': { targetKind: 'utility-pole', label: 'Telegraph pole', isUtility: true },
  hydrant: { targetKind: 'utility-pipe', label: 'Water hydrant', isUtility: true },
  'gas-meter': { targetKind: 'gas-valve', label: 'Gas meter', isUtility: true },
  bench: { targetKind: 'prop', label: 'Bench' },
  bin: { targetKind: 'prop', label: 'Bin' },
  fence: { targetKind: 'prop', label: 'Fence' },
  crate: { targetKind: 'prop', label: 'Crate' },
  'bus-stop': { targetKind: 'prop', label: 'Bus shelter' },
  boulder: { targetKind: 'boulder', label: 'Boulder' },
  rock: { targetKind: 'boulder', label: 'Rock' },
  car: { targetKind: 'vehicle', label: 'Parked car' },
};

/** Physical break/dismantle/salvage/repair prompt for the nearest outdoor breakable prop when equipped or in sandbox/free-edit. */
function breakableAbout(game: Game, ctrl: WorldController): Interactable[] {
  const me = ctrl.getPlayer();
  if (me.posture !== 'stand' || hasTool(me.motion) || ctrl.swimming || ctrl.aloft || ctrl.getRide()) return [];
  const hasBreakTool = Object.entries(game.player.inventory).some(([id, n]) => {
    if (n <= 0) return false;
    const tags = game.content.items.get(id)?.tags;
    return !!tags?.some((t) => t === 'tool:hammer' || t === 'tool:axe' || t === 'tool:digging' || t === 'tool:saw' || t === 'tool:power');
  });
  const freeEdit = sandboxRulesOf(game).freeEdit || !!game.player.flags.sandbox;
  const hasDamaged = Object.keys(structureDamageMapOf(game.world)).length > 0;
  if (!hasBreakTool && !freeEdit && !hasDamaged) return [];

  const open = ctrl.getOpenWorld();
  let best: { obj: { id: string; kind: string; x: number; z: number }; meta: (typeof BREAKABLE_KIND_MAP)[string]; dist: number } | null = null;
  for (const ch of open.near(me.x, me.z, 2.8)) {
    for (const o of ch.objects) {
      const meta = BREAKABLE_KIND_MAP[o.kind];
      if (!meta) continue;
      const dist = Math.hypot(o.x - me.x, o.z - me.z);
      if (dist > 2.6) continue;
      if (!best || dist < best.dist) best = { obj: o, meta, dist };
    }
  }
  if (!best) return [];

  const targetId = best.obj.id || spotId(best.obj.x, best.obj.z);
  const rec = structureIntegrityAt(game.world, targetId);
  if (!hasBreakTool && !freeEdit && !rec) return [];

  const districtId = game.world.places[game.player.location]?.district ?? '';
  const perm = canEditWorldTarget(game, game.player.id, {
    kind: best.meta.targetKind,
    isPublic: true,
    isUtility: best.meta.isUtility,
  });
  const payload = JSON.stringify({
    op: rec?.broken ? 'repair' : 'break',
    targetKind: best.meta.targetKind,
    targetId,
    x: Math.round(best.obj.x * 100) / 100,
    z: Math.round(best.obj.z * 100) / 100,
    label: best.meta.label,
    districtId,
    isUtility: !!best.meta.isUtility,
  });
  if (rec?.broken) {
    const req = repairRequirementsFor(game, rec);
    if (req.canSelfRepair) {
      const svcPayload = JSON.stringify({ ...JSON.parse(payload), op: 'service' });
      void svcPayload;
      return [
        {
          id: `structure:${targetId}`,
          kind: 'structure',
          label: best.meta.label,
          detail: 'Damaged — you have the tools and skill to repair',
          verb: 'Repair',
          x: best.obj.x,
          z: best.obj.z,
          blocked: null,
          target: `structure:${payload}`,
          ...(req.serviceCost > 0 ? { more: `Call help (${formatMoney(req.serviceCost)})` } : {}),
        },
      ];
    }
    const svcPayload = JSON.stringify({
      op: 'service',
      targetKind: best.meta.targetKind,
      targetId,
      x: Math.round(best.obj.x * 100) / 100,
      z: Math.round(best.obj.z * 100) / 100,
      label: best.meta.label,
      districtId,
      isUtility: !!best.meta.isUtility,
    });
    return [
      {
        id: `structure:${targetId}`,
        kind: 'structure',
        label: best.meta.label,
        detail: `${req.missingReasons[0] ?? 'Needs a technician'} — or wait for town crew`,
        verb: req.serviceCost > 0 ? `Call help (${formatMoney(req.serviceCost)})` : 'Call help',
        x: best.obj.x,
        z: best.obj.z,
        blocked: null,
        target: `structure:${svcPayload}`,
      },
    ];
  }
  const matId = inferMaterialForKind(best.obj.kind);
  return [
    {
      id: `structure:${targetId}`,
      kind: 'structure',
      label: best.meta.label,
      detail: rec ? `${rec.integrity}/${rec.maxIntegrity} HP` : perm.requiresGuard ? 'Protected — press twice to confirm' : `Material: ${matId}`,
      verb: perm.requiresGuard ? 'Break (guarded)' : 'Dismantle',
      x: best.obj.x,
      z: best.obj.z,
      blocked: null,
      target: `structure:${payload}`,
      ...(rec ? { more: 'Repair' } : {}),
    },
  ];
}

function besideIt(t: { x: number; z: number; w: number; d: number; yawRad: number }, me: { x: number; z: number }): number {
  const at = worldToDeck(t, me);
  return Math.hypot(Math.max(0, Math.abs(at.x) - t.w / 2), Math.max(0, Math.abs(at.z) - t.d / 2));
}

/** What there is to do with something they have sent out: their hands are full of the controller. */
function byDrone(game: Game, ctrl: WorldController): Interactable[] {
  const drone = ctrl.getDrone()!;
  const sent = droneOf(game.world)!;
  const base = { kind: 'drone' as const, blocked: null, x: drone.x, z: drone.z };
  const what = (id: string) => game.content.items.get(id)?.label ?? id;
  const now = drone.saved(sent, ctrl.getOpenWorld());
  const pile = inItsReach(game, game.player.id, now);
  const done = discoveredLandmarksOf(game.world);
  const roverLandmarks = ctrl
    .getOpenWorld()
    .surfaceLandmarksNear(drone.x, drone.z, 6.5)
    .map((lm): Interactable => ({
      id: `landmark:${lm.id}`,
      kind: 'landmark',
      label: lm.label,
      detail: done[lm.id] ? 'Logged in Lore Codex' : 'Rover sensor range — sample & log',
      verb: done[lm.id] ? 'Sampled' : 'Explore & sample',
      x: lm.x,
      z: lm.z,
      blocked: done[lm.id] ? 'Already explored and logged in the Lore Codex.' : null,
      target: `core-life.explore-landmark||${lm.id}`,
    }));
  return [
    ...roverLandmarks,
    ...(pile ? [{ ...base, id: `drone:take:${pile.id}`, label: what(pile.items[0]!.id), verb: 'Take hold of it' }] : []),
    ...(drone.homing ? [] : [{ ...base, id: 'drone:home', label: drone.kind.label, verb: 'Bring it back' }]),
    ...(drone.kind.camera ? [{ ...base, id: 'drone:photo', label: 'Camera', verb: 'Take a photo' }] : []),
    ...(sent.load && now.up < 3 ? [{ ...base, id: 'drone:drop', label: what(sent.load.item), verb: 'Set it down here' }] : []),
  ];
}

/** Up out of the air, down into it, or on to another world: what whoever flies a skiff can do from the controls. */
function bySkiff(game: Game, ctrl: WorldController): Interactable[] {
  const { x, z } = ctrl.getPlayer();
  const base = { kind: 'deck' as const, blocked: null, x, z };
  const { space } = ctrl;
  if (!space)
    return ctrl.canLeaveAir ? [{ ...base, id: 'deck:space', label: 'Open space', detail: 'Up out of the air', verb: 'Leave for space' }] : [];
  if (space.until !== undefined) return [{ ...base, ...courseEnd(game) }];
  const near = portsOf(game).find((p) => p.id === space.near);
  return [
    ...(near ? [{ ...base, id: 'deck:down', label: near.label, detail: 'Below you', verb: 'Come down' }] : []),
    ...game.options(game.player.id, { action: 'spacecraft.skiff-course' }).map((o) => ({
      ...base,
      id: `deck:course:${o.variant}`,
      label: portsOf(game).find((p) => p.id === o.variant)?.label ?? o.label,
      detail: o.description,
      verb: 'Set a course',
      blocked: o.enabled ? null : (o.reason ?? 'Not now.'),
      target: o.key,
    })),
  ];
}
const courseEnd = (game: Game) => {
  const { to } = spaceOf(game.world, game.player.id)!;
  return {
    id: 'deck:wait',
    label: portsOf(game).find((p) => p.id === to)?.label ?? 'On course',
    detail: `${flightTime(spaceLeft(game.world, game.player.id))} to go`,
    verb: 'Wait until you arrive',
    target: 'spacecraft.skiff-wait||',
  };
};

/** Out in open space, what is wrong with a hull and what has drifted by. */
function drifting(game: Game, ctrl: WorldController, everything: boolean): Interactable[] {
  const speed = ctrl.getRide()?.state.speed ?? 0;
  return ctrl
    .getOutThere()
    .filter((t) => everything || t.far <= REACH_M)
    .map((t) => ({
      id: `adrift:${t.id}`,
      kind: 'adrift' as const,
      label: t.label,
      detail: t.detail ?? (everything ? `${Math.round(t.far)} m off` : undefined),
      verb: t.kind === 'mark' ? 'Mend' : 'Bring it in',
      x: t.x,
      z: t.z,
      blocked: game.stat(game.player.id, 'need.energy') < 4 ? 'You’re too tired.' : Math.abs(speed) > 5 ? 'Slow down first.' : null,
      target: t.kind === 'mark' ? `spacecraft.mend||${t.id}` : 'spacecraft.salvage||',
      beside: [t.id],
    }));
}

/** Something to hitch up behind what they drive, or let go of there. */
function behindIt(ctrl: WorldController): Interactable[] {
  const helm = ctrl.getHelm();
  if (!helm || helm.guestOf || helm.transitId || helm.spec.by || helm.spec.air || helm.spec.w < 1 || Math.abs(helm.state.speed) > 0.7) return [];
  const { x, z } = ctrl.getPlayer();
  const shoving = ctrl.getShoving();
  const base = { kind: 'shove' as const, blocked: null, x, z };
  if (shoving.tow) return [{ ...base, id: 'shove:unhitch', label: 'On the towbar', verb: 'Unhitch it', target: 'unhitch' }];
  const it = shoving.toHitch(helm.spec, helm.state);
  return it ? [{ ...base, id: 'shove:hitch', label: it.label, detail: 'Right behind you', verb: 'Hitch it up', target: 'hitch' }] : [];
}

/** What there is to do on something with a deck: the wheel, somewhere to sit, the way off, a line over the side. */
function onDeck(game: Game, ctrl: WorldController): Interactable[] {
  const me = ctrl.getPlayer();
  const on = ctrl.getDeck();
  const base = { kind: 'deck' as const, blocked: null };
  if (!on) {
    const { spec, state } = ctrl.getRide()!;
    if (spec.deck?.afoot) return [{ ...base, id: 'deck:ashore', label: spec.label, verb: 'Let go', x: me.x, z: me.z }];
    if (spec.deck?.low || spec.deck?.cab)
      return Math.abs(state.speed) > 1.2
        ? []
        : [
            { ...base, id: 'deck:ashore', label: spec.label, verb: 'Get out', x: me.x, z: me.z },
            ...(spec.deck.cab
              ? [{ ...base, id: 'deck:leave', label: 'The back', verb: 'Climb onto', x: me.x, z: me.z }]
              : spec.deck.seats.length
                ? [{ ...base, id: 'deck:leave', label: 'The next seat', verb: 'Climb over', x: me.x, z: me.z }]
                : []),
          ];
    const leave = {
      ...base,
      id: 'deck:leave',
      label: spec.label,
      verb: spec.air ? 'Leave the controls' : spec.deck?.team ? 'Put down the reins' : 'Let go of the wheel',
      x: me.x,
      z: me.z,
    };
    return spec.air?.kind === 'skiff' ? [...drifting(game, ctrl, false), leave, ...bySkiff(game, ctrl)] : [leave];
  }
  const { deck, ride, aboard } = on;
  const out: Interactable[] = [];
  const gap = (p: { x: number; z: number }) => Math.hypot(p.x - aboard.x, p.z - aboard.z);
  if (!ride.guestOf && gap(deck.helm) < 0.95 && (!aboard.sits || deck.low))
    out.push({
      ...base,
      id: 'deck:helm',
      label: ride.spec.air ? 'The controls' : ride.spec.mode === 'cog' ? 'The tiller' : deck.team ? 'The reins' : 'The wheel',
      verb: ride.spec.air || deck.team ? 'Take them' : 'Take it',
      ...onDeckToWorld(ride.state, deck.helm),
    });
  if (deck.low) {
    if (Math.abs(ride.state.speed) <= 1.2) out.push({ ...base, id: 'deck:ashore', label: ride.spec.label, verb: 'Get out', x: me.x, z: me.z });
    return out;
  }
  const [seat] = [...deck.seats].sort((a, b) => gap(a) - gap(b));
  if (seat && gap(seat) < 1.1 && !aboard.sits)
    out.push({
      kind: 'seat',
      id: 'deck:seat',
      label: ride.spec.air ? 'A seat' : ride.spec.mode === 'cog' ? 'The hatch' : deck.cab ? 'The passenger seat' : 'The bench',
      verb: 'Sit down',
      blocked: null,
      ...onDeckToWorld(ride.state, seat),
    });
  if (ctrl.space?.until !== undefined && !ride.guestOf) out.push({ ...base, x: me.x, z: me.z, ...courseEnd(game) });
  if (ride.spec.air) {
    // Before the seats and the controls, or there would be no getting out for things to press.
    if (!ctrl.airborne && Math.abs(ride.state.speed) < 0.7 && !aboard.sits) out.push({ ...base, id: 'deck:ashore', label: 'The door', verb: 'Step out', x: me.x, z: me.z }); // prettier-ignore
  } else if (Math.abs(ride.state.speed) < 0.7) {
    const shore = ctrl.getOpenWorld().nearestFree(me.x, me.z, 0.34);
    if (Math.hypot(shore.x - me.x, shore.z - me.z) <= 2.6 && !ctrl.getOpenWorld().blocked(shore.x, shore.z, 0.3))
      out.push({
        ...base,
        id: 'deck:ashore',
        ...(ride.spec.by
          ? { label: 'The shore', verb: 'Step ashore' }
          : deck.cabin && !deck.cab
            ? { label: 'The door', verb: 'Step out' }
            : { label: 'The ground', verb: 'Step down' }),
        ...shore,
      });
    if (!aboard.sits) out.push(...fishingHere(game, ctrl, false));
  }
  return out;
}

/** Every bed here at once. */
export const ALL_BEDS = '#all';
/** How far someone stands from the boards of a bed. */
const offBed = (t: { x: number; z: number; w: number; d: number }, me: { x: number; z: number }) =>
  Math.hypot(Math.max(0, Math.abs(t.x - me.x) - t.w / 2), Math.max(0, Math.abs(t.z - me.z) - t.d / 2));

const REACH = { bed: 0.75, person: 1.9, station: 1.55, item: 1.5, seat: 1.5, surface: 0.85 } as const;

const TIMES = ['', '', 'twice', 'three times', 'four times', 'five times', 'six times', 'seven times', 'eight times', 'nine times', 'ten times'];
/** Why it won't move for them, and how far off they are. */
function tooHeavy(short: number, braked: boolean): string {
  const by = short * 1.1;
  const need = by < 1.5 ? 'a bit more strength than you have' : `about ${TIMES[Math.round(by)] ?? `${Math.round(by)} times`} your strength`;
  return braked ? `Locked, with the brakes on. It would take ${need}.` : `Too heavy. It would take ${need}.`;
}

/**
 * What can be used from where the player stands, nearest first. With `everything`, the whole room counts as in
 * reach: for views where you choose instead of walking.
 */
export function interactablesNear(game: Game, ctrl: WorldController, everything = false): Interactable[] {
  if (ctrl.getDrone()) return byDrone(game, ctrl);
  // Up in a tree there is only the tree.
  if (ctrl.inTree) return treesAbout(game, ctrl, 0);
  if (ctrl.onLadder) {
    const l = ctrl.onLadder;
    const me = ctrl.getPlayer();
    const out: Interactable[] = [];
    if (l.up < l.top - 0.1)
      out.push({
        id: 'ladder:up',
        kind: 'ladder',
        label: l.kind === 'scaffold' ? 'Scaffold' : 'Ladder',
        verb: 'Climb up',
        x: me.x,
        z: me.z,
        blocked: null,
        target: 'up',
      });
    out.push({
      id: 'ladder:down',
      kind: 'ladder',
      label: l.kind === 'scaffold' ? 'Scaffold' : 'Ladder',
      verb: 'Climb down',
      x: me.x,
      z: me.z,
      blocked: null,
      target: 'down',
    });
    return out;
  }
  if (ctrl.onPoleOrLine) {
    const lc = ctrl.onPoleOrLine;
    const me = ctrl.getPlayer();
    if (lc.mode === 'wire' && lc.span) {
      const label = lc.span.kind === 'cable' ? 'Insulated cable line' : lc.span.kind === 'telegraph' ? 'Telegraph wire' : 'Overhead power line';
      return [
        { id: 'pole:wire-fwd', kind: 'pole', label, verb: 'Keep crossing', x: me.x, z: me.z, blocked: null, target: 'wire-fwd' },
        { id: 'pole:wire-back', kind: 'pole', label, verb: 'Turn back', x: me.x, z: me.z, blocked: null, target: 'wire-back' },
        { id: 'pole:drop', kind: 'pole', label, verb: 'Drop down', x: me.x, z: me.z, blocked: null, target: 'drop' },
      ];
    }
    const label = lc.pole.kind === 'telegraph' ? 'Telegraph pole' : 'Utility pole';
    const out: Interactable[] = [];
    if (lc.up < lc.top - 0.1) out.push({ id: 'pole:up', kind: 'pole', label, verb: 'Climb up', x: me.x, z: me.z, blocked: null, target: 'up' });
    out.push({ id: 'pole:down', kind: 'pole', label, verb: 'Climb down', x: me.x, z: me.z, blocked: null, target: 'down' });
    const commY = lc.pole.commY ?? lc.pole.topY;
    const spans = ctrl.getOpenWorld().wireSpansForPole(lc.pole.id);
    for (const s of spans) {
      const reachY = s.kind === 'power' ? (lc.pole.powerY ?? lc.pole.topY) : commY;
      if (lc.pole.y + lc.up < reachY - 1.35) continue;
      if (s.kind === 'cable') {
        out.push({
          id: `pole:span:${s.id}`,
          kind: 'pole',
          label: 'Lower-rack cable line',
          detail: 'Insulated — safe to cross',
          verb: 'Cross cable line',
          x: me.x,
          z: me.z,
          blocked: null,
          target: 'cross',
          spanId: s.id,
        });
      } else if (s.kind === 'telegraph') {
        out.push({
          id: `pole:span:${s.id}`,
          kind: 'pole',
          label: 'Telegraph wire',
          detail: 'Low-voltage line',
          verb: 'Cross telegraph line',
          x: me.x,
          z: me.z,
          blocked: null,
          target: 'cross',
          spanId: s.id,
        });
      } else {
        const dead = !!cutIn(game.world, s.district);
        out.push({
          id: `pole:span:${s.id}`,
          kind: 'pole',
          label: dead ? 'Power line (dead)' : 'Power line (LIVE)',
          detail: dead ? 'District power is out' : 'Shock hazard!',
          verb: dead ? 'Cross power line (dead)' : 'Cross power line (LIVE — shock hazard!)',
          x: me.x,
          z: me.z,
          blocked: null,
          target: 'cross',
          spanId: s.id,
        });
      }
    }
    return out;
  }
  const hatch = ctrl.getHatch();
  const me = ctrl.getPlayer();
  const held = heldOf(game.world, game.player.id);
  if (held && held.as !== 'stay' && held.place === game.player.location) {
    // Before whoever decides there is one thing to do, and that is to answer.
    if (held.court) return [];
    // What is in there, and whoever stands at the bars.
    const things = heldReach(game, ctrl.getCell(), me, everything ? Infinity : 0.95).map((t) => ({ ...t, kind: 'held' as const }));
    return [...things, ...nearby(game, ctrl, everything).filter((i) => i.kind === 'person')];
  }
  const list = nearby(game, ctrl, everything);
  if (!hatch || ctrl.getRide() || (!everything && Math.hypot(hatch.x - me.x, hatch.z - me.z) > 1.7)) return list;
  const [label, verb] = ctrl.isOutside ? [hatch.room.name, 'Climb down'] : ['Hatch to the roof', 'Climb up'];
  return [{ id: 'hatch:roof', kind: 'hatch', label, verb, x: hatch.x, z: hatch.z, blocked: null }, ...list];
}

function nearby(game: Game, ctrl: WorldController, everything: boolean): Interactable[] {
  const me = ctrl.getPlayer();
  const zone = ctrl.getZone();
  const outdoors = zone.kind === 'exterior';
  const far = (p: { x: number; z: number }) => Math.hypot(p.x - me.x, p.z - me.z);
  const reach = (metres: number) => (everything ? (outdoors ? 30 : Infinity) : metres);
  const out: Interactable[] = [];

  const stuck = zone.plan?.props.find((p) => p.kind === 'sewer-blockage');
  // From the walkway beside it.
  if (stuck && offBed(stuck, me) <= reach(2.3))
    out.push({ id: 'blockage', kind: 'well', label: 'The blockage', detail: 'Half the street is behind it', verb: 'Clear it', x: stuck.x, z: stuck.z, blocked: null, target: 'water.unblock', beside: [] }); // prettier-ignore
  for (const latProp of zone.plan?.props ?? []) {
    if (latProp.kind !== 'sewer-lateral-blocked' || !latProp.stationId?.startsWith('lateral:')) continue;
    if (offBed(latProp, me) > reach(2.5)) continue;
    const placeId = latProp.stationId.slice(8);
    const placeName = game.world.places[placeId]?.name ?? placeId;
    out.push({
      id: `lateral:${placeId}`,
      kind: 'well',
      label: `Blocked lateral (${placeName})`,
      detail: 'Drainage is backing up into the building above',
      verb: 'Clear lateral',
      x: latProp.x,
      z: latProp.z,
      blocked: null,
      target: 'water.clear-lateral',
      beside: [lateralToken(placeId)],
    });
  }
  if (!outdoors) {
    const placeId = game.player.location;
    const st = indoorClimate(game.world, placeId);
    const hearth = zone.plan?.props.find((p) => p.stationId === 'climate:hearth');
    if (hearth && offBed(hearth, me) <= reach(2.4)) {
      if (st.sootHigh) {
        out.push({
          id: 'climate:sweep',
          kind: 'well',
          label: `Chimney flue (${st.soot}% soot)`,
          detail: st.sootBlocked ? 'Blocked — sweep before lighting' : 'Heavy soot buildup',
          verb: 'Sweep chimney',
          x: hearth.x,
          z: hearth.z,
          blocked: null,
          target: 'climate.sweep-chimney',
          beside: [],
        });
      } else {
        const fuel = ['firewood', 'coal', 'sticks'].some((id) => (game.player.inventory[id] ?? 0) > 0);
        out.push({
          id: 'climate:hearth',
          kind: 'well',
          label: hearth.kind.startsWith('woodstove') ? 'Woodstove' : hearth.kind.startsWith('brazier') ? 'Brazier' : 'Fireplace',
          detail: st.fireLit ? `Burning (${st.fireFuel ?? 'firewood'}, ${st.fireMinutesLeft} min left)` : `${st.tempC} °C indoors`,
          verb: st.fireLit ? 'Stoke fire' : 'Light fire',
          x: hearth.x,
          z: hearth.z,
          blocked: fuel ? null : 'You need firewood, coal, or sticks.',
          target: 'climate.light-fire',
          beside: [],
        });
      }
    }
    const tstat = zone.plan?.props.find((p) => p.stationId === 'climate:thermostat');
    if (tstat && offBed(tstat, me) <= reach(2.3)) {
      out.push({
        id: 'climate:thermostat',
        kind: 'well',
        label: tstat.kind === 'env-climate' ? 'Climate control' : 'Thermostat',
        detail: `${st.tempC} °C · target ${st.mode === 'off' ? 'off' : `${st.targetC} °C ${st.mode}`}${st.issue ? ` · ${st.issue}` : ''}`,
        verb: 'Adjust',
        x: tstat.x,
        z: tstat.z,
        blocked: null,
        target: 'climate.thermostat',
        beside: [],
      });
    }
  }

  if (outdoors) {
    const ride = ctrl.getRide();
    const ow = ctrl.getOpenWorld();
    for (const d of everything ? ow.doorsNear(me.x, me.z, 60) : [ctrl.getDoorInReach()]) {
      const door = d && describeDoor(game, d, ctrl);
      if (!door) continue;
      // Suppress redundant [Enter] teleport prompt when standing at another open, walkable modular front door.
      if (
        !everything &&
        !d!.openAir &&
        d!.placeId !== game.player.location &&
        !ctrl.weightless &&
        !ride &&
        !door.blocked &&
        ow.getInteriorMode() !== 'low'
      ) {
        const b = ow.buildingOf(d!.placeId);
        if (b && !b.solid && ow.modularDoorsNear(me.x, me.z, 2.6).some((md) => md.buildingId === b.id)) continue;
      }
      out.push(door);
    }
    // Everything else needs both hands free. A boat at rest leaves them so, and a stopped rover lets you sample landmarks & operate ISRU.
    // Hands on something: that is all there is to do.
    const holding = !everything && ctrl.getShoving().hold;
    if (holding) return [{ id: 'shove:off', kind: 'shove', label: 'Hands on it', detail: 'Walk to push or pull', verb: 'Let go', x: me.x, z: me.z, blocked: null, target: 'off' }]; // prettier-ignore
    const inSlowRover = !!ride && (ride.spec.mode === 'surface-rover' || ride.spec.mode === 'ley-carriage') && Math.abs(ride.state.speed) < 1.2;
    if (ride?.spec.deck && !inSlowRover) return [...out, ...onDeck(game, ctrl), ...behindIt(ctrl)];
    if (ride && !inSlowRover) return ride.spec.by === 'boat' && Math.abs(ride.state.speed) < 0.7 ? [...out, ...fishingHere(game, ctrl, false)] : [...out, ...behindIt(ctrl)]; // prettier-ignore
    if (inSlowRover) {
      const doneLandmarks = discoveredLandmarksOf(game.world);
      for (const lm of ctrl.getOpenWorld().surfaceLandmarksNear(me.x, me.z, reach(7.5))) {
        const done = !!doneLandmarks[lm.id];
        out.push({
          id: `landmark:${lm.id}`,
          kind: 'landmark',
          label: lm.label,
          detail: done ? 'Logged in Lore Codex' : 'Sample from rover cab',
          verb: done ? 'Sampled' : 'Sample',
          x: lm.x,
          z: lm.z,
          blocked: done ? 'Already explored and logged in the Lore Codex.' : null,
          target: `core-life.explore-landmark||${lm.id}`,
        });
      }
      for (const st of ctrl.getOpenWorld().isruNear(me.x, me.z, reach(5.5))) {
        out.push({
          id: `isru:${st.id}:harvest`,
          kind: 'isru',
          label: st.label,
          detail: st.arcane ? 'Gather luminous aether dust' : 'Harvest regolith & water ice',
          verb: st.arcane ? 'Gather dust' : 'Harvest ice',
          x: st.x,
          z: st.z,
          blocked: null,
          target: 'spacecraft.isru-harvest||',
        });
      }
      return [...out, ...onDeck(game, ctrl), ...behindIt(ctrl)];
    }
    if (ctrl.weightless) return [...out, ...drifting(game, ctrl, everything)];
    // Under the water, only what is down there.
    if (ctrl.diving) {
      const lies = ctrl.getOpenWorld().sunkenNear(me.x, me.z, SEARCH_M);
      if (lies)
        out.push({
          id: `sunken:${lies.id}`,
          kind: 'sunken',
          label: { wreck: 'A wreck', ruin: 'Drowned ruins', boat: 'A sunken boat' }[lies.what],
          verb: 'Search',
          x: lies.x,
          z: lies.z,
          blocked: searchedSunken(game).includes(lies.id) ? 'Already searched.' : null,
        });
      if (everything) out.push({ id: 'water:up', kind: 'water', label: 'The shore', verb: 'Swim up', x: me.x, z: me.z, blocked: null, target: 'up' });
      return out;
    }
    // From the air or a rooftop, what is on the ground is out of reach (never suppress upstairs indoor rooms).
    const insideUpperRoom = ctrl.getOpenWorld().houseAt(me.x, me.z, me.y);
    if (!everything && !insideUpperRoom && me.y - ctrl.groundAt(me.x, me.z) > 1.2) return out;
    const doneLandmarks = discoveredLandmarksOf(game.world);
    for (const lm of ctrl.getOpenWorld().surfaceLandmarksNear(me.x, me.z, reach(5.5))) {
      const done = !!doneLandmarks[lm.id];
      out.push({
        id: `landmark:${lm.id}`,
        kind: 'landmark',
        label: lm.label,
        detail: done ? 'Logged in Lore Codex' : 'Surface landmark — sample & log',
        verb: done ? 'Sampled' : 'Explore & sample',
        x: lm.x,
        z: lm.z,
        blocked: done ? 'Already explored and logged in the Lore Codex.' : null,
        target: `core-life.explore-landmark||${lm.id}`,
      });
    }
    for (const cp of ctrl.getOpenWorld().civicPropsNear(me.x, me.z, reach(4.2))) {
      if (cp.kind !== 'notice-board') continue;
      out.push({
        id: `civic:${cp.id}`,
        kind: 'civic',
        label: cp.label,
        detail: `Laws, treaties & market rates in ${cp.areaName}`,
        verb: 'Read town notices',
        x: cp.x,
        z: cp.z,
        blocked: null,
        target: 'governments.read-notices||',
      });
    }
    for (const hs of ctrl.getOpenWorld().hazardsNear(me.x, me.z, reach(6.5))) {
      if (hs.fire > 0) {
        out.push({
          id: `hazard:${hs.id}:douse`,
          kind: 'hazard',
          label: hs.label,
          detail: 'Active fire — douse flames before they spread',
          verb: 'Douse fire',
          x: hs.x,
          z: hs.z,
          blocked: null,
          target: hs.kind === 'house' && hs.houseId ? `building.extinguish||${hs.houseId}/douse` : 'building.douse-town-fire||',
        });
        if (!hs.brigade) {
          out.push({
            id: `hazard:${hs.id}:brigade`,
            kind: 'hazard',
            label: `${hs.label} — emergency`,
            detail: 'Dispatch era-matched fire brigade',
            verb: 'Call brigade',
            x: hs.x,
            z: hs.z,
            blocked: null,
            target: hs.kind === 'house' && hs.houseId ? `building.call-brigade||${hs.houseId}/brigade` : 'building.call-town-brigade||',
          });
        }
      }
      if (hs.gutterBlocked) {
        out.push({
          id: `hazard:${hs.id}:gutter`,
          kind: 'hazard',
          label: `${hs.label} gutters`,
          detail: 'Overflowing debris soaking the walls',
          verb: 'Clear clogged gutter',
          x: hs.x,
          z: hs.z,
          blocked: null,
          target: hs.kind === 'house' && hs.houseId ? `building.clear-gutter||${hs.houseId}/clear` : 'building.clear-town-gutter||',
        });
      }
      if (hs.charred > 0 || hs.damp >= 25) {
        out.push({
          id: `hazard:${hs.id}:repair`,
          kind: 'hazard',
          label: `${hs.label} damage`,
          detail: hs.charred > 0 ? 'Charred siding and roof damage' : 'Damp water stains along wall',
          verb: 'Repair damage',
          x: hs.x,
          z: hs.z,
          blocked: null,
          target: hs.kind === 'house' && hs.houseId ? `building.repair-piece||${hs.houseId}/repair` : 'building.repair-town-damage||',
        });
      }
    }
    for (const st of ctrl.getOpenWorld().industrySitesNear(me.x, me.z, reach(6.5))) {
      const recipes = recipesForFacility(st.kind, st.era);
      const first = recipes[0];
      if (first) {
        out.push({
          id: `industry:${st.id}:work`,
          kind: 'industry',
          label: st.label,
          detail: `${first.label} (+${first.pay} pay)`,
          verb: first.label,
          x: st.x,
          z: st.z,
          blocked: st.status === 'no-power' ? `${st.label} has no power.` : st.status === 'damaged' ? `${st.label} halted by fire.` : null,
          target: `industry.work-facility||${st.facilityId}~${first.id}`,
          beside: [`industry:${st.facilityId}`],
        });
      }
      out.push({
        id: `industry:${st.id}:inspect`,
        kind: 'industry',
        label: `${st.label} yard`,
        detail: `Status: ${st.status} — inspect stock levels`,
        verb: 'Inspect stock',
        x: st.x,
        z: st.z,
        blocked: null,
        target: `industry.inspect-supply||fac:${st.facilityId}`,
        beside: [`industry:${st.facilityId}`],
      });
    }
    if (game.content.isLoaded('transport'))
      for (const ws of ctrl.getOpenWorld().workshopsNear(me.x, me.z, reach(6.5))) {
        const mine = vehiclesOf(game, game.player.id).filter((v) => !v.stolen);
        const v = mine[0];
        const beside = [`workshop:${ws.id}`];
        if (v) {
          const name = v.customName ?? v.kind;
          out.push({
            id: `workshop:${ws.id}:service`,
            kind: 'workshop',
            label: ws.label,
            detail: `Service ${name} (${vehicleHealthPct(v)}% cond)`,
            verb: 'Service vehicle',
            x: ws.x,
            z: ws.z,
            blocked: null,
            target: `transport.service||${v.uid}`,
            beside,
          });
          out.push({
            id: `workshop:${ws.id}:refuel`,
            kind: 'workshop',
            label: ws.label,
            detail: `Refuel or recharge ${name}`,
            verb: 'Refuel vehicle',
            x: ws.x,
            z: ws.z,
            blocked: null,
            target: `transport.refuel||${v.uid}`,
            beside,
          });
          const nextMod = VEHICLE_MODS.find((m) => !v.mods?.includes(m.id));
          if (nextMod) {
            out.push({
              id: `workshop:${ws.id}:upgrade`,
              kind: 'workshop',
              label: ws.label,
              detail: `${nextMod.label} for ${name}`,
              verb: 'Upgrade vehicle',
              x: ws.x,
              z: ws.z,
              blocked: null,
              target: `transport.upgrade||${v.uid}~${nextMod.id}`,
              beside,
            });
          }
        }
        const bp = VEHICLE_BLUEPRINTS.find((b) => b.era === ws.era) ?? VEHICLE_BLUEPRINTS[0];
        if (bp) {
          out.push({
            id: `workshop:${ws.id}:build`,
            kind: 'workshop',
            label: `${ws.label} — ${bp.label}`,
            detail: 'Assemble from supply-chain parts',
            verb: 'Build custom vehicle',
            x: ws.x,
            z: ws.z,
            blocked: null,
            target: `transport.manufacture||${bp.id}`,
            beside,
          });
        }
      }
    if (game.content.isLoaded('water'))
      for (const s of ctrl.getOpenWorld().sanitationNear(me.x, me.z, reach(6.5))) {
        const beside = [sanitationToken(s.siteId)];
        if (s.kind === 'privy-cesspit' || s.kind === 'septic-tank') {
          out.push({
            id: `sanitation:${s.id}:empty`,
            kind: 'sanitation',
            label: s.label,
            detail: `${Math.round(s.fill)}% full${s.overflowing ? ' · overflowing!' : ` · odor ${s.odor}%`}`,
            verb: s.kind === 'septic-tank' ? 'Pump septic' : 'Empty cesspit',
            x: s.x,
            z: s.z,
            blocked: null,
            target: `water.empty-cesspit||${s.siteId}`,
            beside,
          });
        } else {
          out.push({
            id: `sanitation:${s.id}:operate`,
            kind: 'sanitation',
            label: s.label,
            detail: `${TREATMENT_STAGES[s.stage]} (${Math.round(s.fill)}% load)`,
            verb: 'Run treatment stage',
            x: s.x,
            z: s.z,
            blocked: null,
            target: `water.operate-treatment||${s.siteId}`,
            beside,
          });
        }
        if ((game.player.inventory['raw-sludge'] ?? 0) >= 1) {
          out.push({
            id: `sanitation:${s.id}:compost`,
            kind: 'sanitation',
            label: `${s.label} compost bin`,
            detail: 'Cure raw sludge into farm fertilizer',
            verb: 'Cure compost',
            x: s.x,
            z: s.z,
            blocked: null,
            target: 'water.compost-sludge||',
            beside,
          });
        }
      }
    for (const g of ctrl.getOpenWorld().gatheringsNear(me.x, me.z, reach(6.5))) {
      out.push({
        id: `gathering:${g.kind}:${g.id}`,
        kind: 'gathering',
        label: g.label,
        detail: g.kind === 'market-day' ? 'Fresh stalls & neighborly gossip' : 'Open ward debate & civic updates',
        verb: g.kind === 'market-day' ? 'Join Market Day' : 'Join Council Debate',
        x: g.x,
        z: g.z,
        blocked: null,
        target: 'core-life.join-town-gathering||',
        beside: [`gathering:${g.kind}`],
      });
      if (g.kind === 'council-debate') {
        out.push({
          id: `justice:council-motion:${g.id}`,
          kind: 'justice',
          label: `${g.label} Podium`,
          detail: 'Table or debate a live civic law motion',
          verb: 'Debate Council Motion',
          x: g.x,
          z: g.z,
          blocked: null,
          target: 'governments.table-motion||',
          beside: ['gathering:council-debate'],
        });
      }
    }
    for (const barn of ctrl.getOpenWorld().barnsNear(me.x, me.z, reach(6.8))) {
      out.push({
        id: `barn:${barn.id}`,
        kind: 'barn',
        label: barn.name,
        detail: `Pasture ${barn.pastureQuality}% · ${barn.manureStored} manure ready`,
        verb: 'Tend barn & compost',
        x: barn.x,
        z: barn.z,
        blocked: null,
        target: `animals.barn-compost|${barn.paddockId}|`,
        beside: [`barn:${barn.paddockId}`],
      });
    }
    for (const cv of ctrl.getOpenWorld().caravansNear(me.x, me.z, reach(6.5))) {
      out.push({
        id: `caravan:${cv.id}`,
        kind: 'caravan',
        label: cv.label,
        detail: `Wholesale cargo · Escort reward ${cv.escortReward}`,
        verb: 'Trade with caravan',
        x: cv.x,
        z: cv.z,
        blocked: null,
        target: `industry.trade-caravan|${cv.caravanId}|`,
        beside: [`caravan:${cv.caravanId}`],
      });
    }
    for (const rc of ctrl.getOpenWorld().railDepotsNear(me.x, me.z, reach(7.5))) {
      out.push({
        id: `rail:${rc.ox}:${rc.z}`,
        kind: 'rail',
        label: rc.label,
        detail: 'Inter-district scheduled rail service',
        verb: 'Board train',
        x: rc.depotX,
        z: rc.depotZ,
        blocked: null,
        target: `rail:${rc.era}`,
      });
    }
    for (const cer of ctrl.getOpenWorld().ceremoniesNear(me.x, me.z, reach(6.5))) {
      out.push({
        id: `ceremony:${cer.id}`,
        kind: 'ceremony',
        label: `${cer.label} Arch`,
        detail: `${cer.guests.length} invited adult guest${cer.guests.length === 1 ? '' : 's'}`,
        verb: 'Begin ceremony / Toast guests',
        x: cer.x,
        z: cer.z,
        blocked: null,
        target: 'social.perform-ceremony||',
        beside: [`ceremony:${cer.id}`],
      });
    }
    for (const j of ctrl.getOpenWorld().justiceNear(me.x, me.z, reach(6.8))) {
      out.push({
        id: `justice:${j.id}`,
        kind: 'justice',
        label: j.label,
        detail: 'Court docket, fines, hearings & civic bounties',
        verb: 'Attend hearing / Check docket',
        x: j.x,
        z: j.z,
        blocked: null,
        target: 'governments.court-docket|inspect|',
        beside: [`justice:${j.district}`],
      });
    }
    for (const b of ctrl.getOpenWorld().businessesNear(me.x, me.z, reach(5.8))) {
      out.push({
        id: `business:${b.businessId}:${b.id}`,
        kind: 'business',
        label: b.name,
        detail: `${b.open ? 'Open' : 'Closed'} · ${b.staffCount} staff on roster`,
        verb: 'Manage business',
        x: b.x,
        z: b.z,
        blocked: null,
        target: `industry.manage-business|shift:${b.businessId}|`,
        beside: [`business:${b.businessId}`],
      });
    }
    for (const st of ctrl.getOpenWorld().isruNear(me.x, me.z, reach(4.8))) {
      out.push({
        id: `isru:${st.id}:harvest`,
        kind: 'isru',
        label: st.label,
        detail: st.arcane ? 'Gather luminous aether dust' : 'Harvest raw regolith & ice',
        verb: st.arcane ? 'Gather dust' : 'Harvest ice',
        x: st.x,
        z: st.z,
        blocked: null,
        target: 'spacecraft.isru-harvest||',
      });
      const refineOpt = game.options(game.player.id, { action: 'spacecraft.isru-propellant' }).find((o) => o.enabled);
      if (refineOpt) {
        out.push({
          id: `isru:${st.id}:refine`,
          kind: 'isru',
          label: refineOpt.label,
          detail: st.arcane ? 'Distill into local Aether Charge credits' : 'Refine into local launch propellant credits',
          verb: st.arcane ? 'Distill' : 'Refine',
          x: st.x,
          z: st.z,
          blocked: null,
          target: refineOpt.key,
        });
      }
      const deployOpt = game.options(game.player.id, { action: 'spacecraft.deploy-rover' }).find((o) => o.enabled);
      if (deployOpt) {
        out.push({
          id: `isru:${st.id}:rover`,
          kind: 'isru',
          label: deployOpt.label,
          detail: st.arcane ? 'Summon pressurized Ley-Carriage' : 'Deploy pressurized Surface Rover',
          verb: st.arcane ? 'Summon' : 'Deploy',
          x: st.x,
          z: st.z,
          blocked: null,
          target: deployOpt.key,
        });
      }
    }
    const hereGId = groundAt(game.world, game.player.location)?.id ?? null;
    for (const hb of ctrl.getOpenWorld().hydroBaysNear(me.x, me.z, reach(4.2))) {
      const ready = canHarvestHydroponics(game, hereGId);
      out.push({
        id: `hydro:${hb.id}:harvest`,
        kind: 'hydro',
        label: hb.label,
        detail: ready
          ? hb.arcane
            ? 'Tend crystal planters & harvest moonberries / starlight herb'
            : 'Tend grow trays & harvest fresh off-world crops'
          : 'Crops regrowing until tomorrow',
        verb: ready ? 'Harvest' : 'Regrowing',
        x: hb.x,
        z: hb.z,
        blocked: ready ? null : 'Crops need until tomorrow to regrow.',
        target: 'spacecraft.harvest-hydroponics||',
      });
      const pantry = colonyPantryOf(game.world, hereGId);
      const hasCrops = Object.entries(pantry).some(([id, qty]) => qty > 0 && id !== 'hull-patch' && id !== 'crystal-seal');
      if (hasCrops) {
        out.push({
          id: `hydro:${hb.id}:pantry`,
          kind: 'hydro',
          label: 'Colony Pantry',
          detail: 'Collect fresh crops harvested by settled colonists',
          verb: 'Collect',
          x: hb.x,
          z: hb.z,
          blocked: null,
          target: 'spacecraft.collect-pantry||',
        });
      }
    }
  } else {
    for (const p of zone.portals) {
      // Walking through a doorway is enough in the views where you walk.
      if (!everything) continue;
      out.push({
        id: `way:${p.id}`,
        kind: 'way',
        label: p.kind === 'exit' ? 'Go outside' : p.label.replace(/^To /, ''),
        verb: 'Go',
        x: p.x,
        z: p.z,
        blocked: null,
        portal: p,
      });
    }
  }
  const myHouseRoom = ctrl.isOutside ? ctrl.getOpenWorld().houseAt(me.x, me.z, me.y) : null;
  const insidePlaceId = myHouseRoom?.placeId ?? game.player.location;
  const jobState = game.player.flags.job as { id?: string } | undefined;
  const jobDef = jobState?.id
    ? game.content.customRegistry<{ id: string; title: string; placeId: string; wagePerHour: number }>('jobs')?.get(jobState.id)
    : undefined;
  if (jobDef && jobDef.placeId === insidePlaceId && (!ctrl.isOutside || myHouseRoom)) {
    const placeTags = game.world.places[insidePlaceId]?.tags ?? [];
    const workKind =
      placeTags.includes('cafe') || placeTags.includes('bar') || placeTags.includes('shop')
        ? 'cafe-bar'
        : placeTags.includes('office') || placeTags.includes('library') || placeTags.includes('study')
          ? 'course'
          : 'workstation';
    const counter = zone.stations.find((s) => s.kind === 'shop' || s.kind === 'cafe-bar' || s.kind === 'workstation' || s.kind === 'course');
    const sx = counter?.x ?? me.x;
    const sz = counter?.z ?? me.z;
    if (!out.some((i) => i.id === 'work:live-shift')) {
      out.push({
        id: 'work:live-shift',
        kind: 'station',
        label: jobDef.title,
        detail: `€${jobDef.wagePerHour}/h shift`,
        verb: 'Start Shift',
        x: sx,
        z: sz,
        blocked: null,
        station: {
          id: `${insidePlaceId}:work-shift`,
          roomId: myHouseRoom?.roomId ?? zone.room.id,
          label: jobDef.title,
          kind: workKind,
          furnitureType: 'counter',
          x: sx,
          z: sz,
          radiusM: 2.5,
          posture: 'stand',
          seats: 1,
        },
      });
    }
  }
  for (const st of zone.stations) {
    if (far(st) > reach(Math.max(REACH.station, st.radiusM ?? 0)) || (st.y !== undefined && Math.abs(me.y - st.y) >= 1.6)) continue;
    // Isolate indoor/outdoor stations so exterior building walls never leak indoor furniture prompts onto the street.
    if (ctrl.isOutside) {
      const stHouseRoom = ctrl.getOpenWorld().houseAt(st.x, st.z, st.y ?? me.y);
      if ((myHouseRoom?.houseId ?? null) !== (stHouseRoom?.houseId ?? null)) continue;
      if (!myHouseRoom && (st.id.startsWith('bldg:') || st.id.startsWith('house:'))) continue;
    }
    out.push({
      id: `station:${st.id}`,
      kind: 'station',
      label: st.label,
      verb: st.id.startsWith('set:') ? 'Play' : st.kind === 'shop' ? (st.label.includes('Shop') ? 'Shop' : 'Order') : 'Use',
      x: st.x,
      z: st.z,
      blocked: stationBlocked(game, st),
      station: st,
    });
  }
  const brawl = brawlOf(game.world);
  for (const n of ctrl.getNpcsPresent()) {
    // Two people with their hands full of each other are past talking to.
    if (brawl && (n.id === brawl.a || n.id === brawl.b)) continue;
    if (far(n) > reach(REACH.person) || fallenOf(game.world.characters[n.id]) || isLost(game.world.characters[n.id])) continue;
    // Isolate indoor/outdoor NPCs so exterior building walls never leak [E] Talk prompts.
    if (ctrl.isOutside) {
      const npcHouseRoom = ctrl.getOpenWorld().houseAt(n.x, n.z, n.y);
      if ((myHouseRoom?.houseId ?? null) !== (npcHouseRoom?.houseId ?? null)) continue;
    }
    // Someone on their way somewhere stops first.
    const passing = game.world.characters[n.id]?.location === STREET;
    const verb = passing ? 'Say hello' : 'Talk';
    const who = game.world.characters[n.id];
    const hold = who && couldFace(game, game.player.id, who) && !unfitToFight(game, game.player.id) ? 'Square up' : undefined;
    out.push({ id: `person:${n.id}`, kind: 'person', label: n.name, detail: n.doing, verb, x: n.x, z: n.z, blocked: null, target: n.id, hold });
  }
  // Someone to cross wooden swords with, or the straw man.
  if (!boutOf(game.world))
    for (const p of partnersHere(game, game.player.id)) {
      const straw = p.id === STRAW;
      const them = straw ? ctrl.strawMan(60) : ctrl.getNpcsPresent().find((n) => n.id === p.id);
      // Offered all over the yard: taking it up walks you over.
      if (!them) continue;
      out.push({
        id: `spar:${p.id}`,
        kind: 'spar',
        label: straw ? (STRAW_NAMES[foeName(game, STRAW)] ?? 'Target') : game.displayName(game.player.id, p.id),
        detail: practiceStyle(game, game.player.id, straw ? 'target' : 'spar').label,
        verb: straw ? 'Practise' : 'Spar',
        x: them.x,
        z: them.z,
        blocked: p.reason ?? unfitToFight(game, game.player.id),
        target: p.id,
      });
    }
  // Someone who means it. Fighting them is never what E does by itself: talking comes first.
  const mine = chosenStyle(game, game.player.id);
  const field = mine.skill && !styleTrouble(game, game.player.id, mine, true) ? 18 : 9;
  if (!boutOf(game.world))
    for (const f of foesHere(game, game.player.id)) {
      const them = ctrl.getNpcsPresent().find((n) => n.id === f.id);
      // As far as either of them can shoot.
      if (!them || far(them) > (f.style && styleById(game, f.style).skill ? 18 : field)) continue;
      out.push({
        id: `foe:${f.id}`,
        kind: 'foe',
        label: f.called ? f.called[0]!.toUpperCase() + f.called.slice(1) : game.displayName(game.player.id, f.id),
        detail: f.called ? 'Not themselves' : 'In earnest',
        verb: 'Fight',
        x: them.x,
        z: them.z,
        blocked: unfitToFight(game, game.player.id),
        target: f.id,
        ...(f.purse ? { more: 'Pay them off' } : {}),
      });
    }
  // Someone here teaches spells, or there is a book that does.
  if (!boutOf(game.world)) {
    const taught = new Map<string, { who?: string; label: string; n: number }>();
    // A book has to be in reach: not from the street outside.
    const indoorsHere = ctrl.isOutside && ctrl.getOpenWorld().houseAt(me.x, me.z, me.y)?.placeId === game.player.location;
    const shut = ctrl.isOutside && !indoorsHere && !game.world.places[game.player.location]?.tags.includes('outdoors');
    for (const { teacher, spell } of lessonsHere(game, game.player.id)) {
      if (shut && !teacher.who) continue;
      const label = teacher.label ?? (teacher.who ? game.displayName(game.player.id, teacher.who) : 'A shelf of old books');
      const t = taught.get(teacher.id) ?? { who: teacher.who, label, n: 0 };
      taught.set(teacher.id, { ...t, n: t.n + (spell ? 1 : 0) });
    }
    for (const [id, t] of taught) {
      const them = t.who ? ctrl.getNpcsPresent().find((n) => n.id === t.who) : me;
      if (!them || (t.who && far(them) > reach(REACH.person))) continue;
      out.push({
        id: `teach:${id}`,
        kind: 'teach',
        label: t.label,
        detail: `${t.n} ${t.n === 1 ? 'spell' : 'spells'} to learn`,
        verb: 'Learn',
        x: them.x,
        z: them.z,
        blocked: null,
        target: id,
      });
    }
  }
  if (outdoors) out.push(...fishingHere(game, ctrl, everything));
  if (outdoors)
    out.push(
      ...treesAbout(game, ctrl, reach(1.35)),
      ...plantsAbout(game, ctrl, everything),
      ...lampAbout(game, ctrl, reach(1.6)),
      ...housesAbout(game, ctrl, everything),
      ...(!everything ? terrainAbout(game, ctrl) : []),
      ...(!everything ? breakableAbout(game, ctrl) : []),
      ...(!everything
        ? ctrl
            .getOpenWorld()
            .laddersNear(me.x, me.z, 1.5)
            .filter((l) => {
              const py = me.y;
              return Math.abs(py - l.y0) < 1.2 || Math.abs(py - l.y1) < 1.2 || !!l.decks?.some((dy) => Math.abs(py - dy) < 1.2);
            })
            .map((l): Interactable => ({
              id: l.id,
              kind: 'ladder',
              label: l.kind === 'scaffold' ? 'Scaffold ladder' : 'Ladder',
              verb: 'Climb',
              x: l.x,
              z: l.z,
              blocked: null,
              ladder: l,
            }))
        : []),
      ...(!everything
        ? ctrl
            .getOpenWorld()
            .polesNear(me.x, me.z, 1.6)
            .map((p): Interactable => ({
              id: `pole:${p.id}`,
              kind: 'pole',
              label: p.kind === 'telegraph' ? 'Telegraph pole' : 'Utility pole',
              detail: p.kind === 'telegraph' ? 'Iron climbing steps' : 'Steps to cable & power lines',
              verb: p.kind === 'telegraph' ? 'Climb telegraph pole' : 'Climb utility pole',
              x: p.x,
              z: p.z,
              blocked: null,
              pole: p,
            }))
        : []),
      ...(!everything
        ? ctrl
            .getOpenWorld()
            .gasValvesNear(me.x, me.z, 1.6)
            .map((v): Interactable => {
              const closed = isGasShutOff(game.world, v.id);
              const leak = !closed && !!gasLeakIn(game.world, v.district);
              return {
                id: `gas-valve:${v.kind}:${v.id}`,
                kind: 'gas-valve',
                label: leak ? `Gas leak — ${v.label}` : v.label,
                detail: leak ? 'Shut off the valve immediately!' : closed ? 'Gas is currently shut off' : 'Quarter-turn shutoff valve',
                verb: closed ? 'Turn gas valve on' : leak ? 'Shut off gas!' : 'Shut off gas valve',
                x: v.x,
                z: v.z,
                blocked: null,
                gasValve: v,
              };
            })
        : []),
      ...(!everything
        ? ctrl
            .getOpenWorld()
            .manholesNear(me.x, me.z, reach(2.4))
            .filter((m) => !m.primary)
            .map((m): Interactable => {
              const full = sewersFull(game.world, m.district);
              return {
                id: `manhole:${m.id}`,
                kind: 'manhole',
                label: `${m.street} sewer manhole`,
                detail: full ?? `Drops straight under ${m.street}`,
                verb: 'Climb down',
                x: m.x,
                z: m.z,
                blocked: full,
                target: sewerId(m.district),
                manhole: m,
              };
            })
        : []),
      ...(!everything
        ? ctrl
            .getOpenWorld()
            .plumbingNear(me.x, me.z, reach(2.2))
            .map((p): Interactable => {
              const off = isStopcockOff(game.world, p.placeId);
              const backed = lateralBackedAt(game.world, p.placeId);
              return {
                id: `plumbing:${p.id}`,
                kind: 'plumbing',
                label: backed ? `Backed-up drain — ${p.label}` : `${p.label} water stopcock`,
                detail: backed ? 'Building sewer lateral is blocked' : off ? 'Building water supply is shut off' : 'Mains water service stopcock',
                verb: backed ? 'Clear drain' : off ? 'Turn on water' : 'Shut off water',
                x: p.x,
                z: p.z,
                blocked: null,
                target: backed ? 'water.clear-lateral' : 'water.stopcock',
                plumbing: p,
                beside: [stopcockToken(p.placeId), lateralToken(p.placeId)],
              };
            })
        : []),
      ...waterAbout(game, ctrl, reach(1.2)),
    );
  const beds = ctrl.getLooseThings().filter((t) => t.kind === 'bed' && offBed(t, me) <= reach(REACH.bed));
  beds.sort((a, b) => offBed(a, me) - offBed(b, me));
  // Where you choose instead of walking, a garden is one thing.
  if (everything && beds.length) {
    const says = beds.map((t) => bedWants(game, savedBed(game, t.id)!).verb);
    const count = (verb: string, what: string) => (says.includes(verb) ? [`${says.filter((v) => v === verb).length} ${what}`] : []);
    const detail = [...count('Pick', 'ready'), ...count('Water', 'thirsty'), ...count('Weed', 'weedy'), ...count('Sow', 'empty')].join(', ');
    out.push({ id: 'bed:all', kind: 'bed', label: 'The beds', detail: detail || 'Growing', verb: 'See to', x: beds[0]!.x, z: beds[0]!.z, blocked: null, target: ALL_BEDS, beside: beds.map((t) => t.id) }); // prettier-ignore
  } else
    for (const t of beds) {
      const bed = savedBed(game, t.id);
      if (bed)
        out.push({
          id: `bed:${t.id}`,
          kind: 'bed',
          label: t.label,
          detail: bedSays(game, bed),
          verb: bedWants(game, bed).verb,
          x: t.x,
          z: t.z,
          blocked: null,
          target: t.id,
          beside: beds.map((q) => q.id),
          ...(bed.crop ? { more: 'More…' } : {}),
        });
    }
  for (const { id, name, spec, state, open } of ctrl.getOthersRides()) {
    if (
      !open ||
      !spec.deck ||
      !takesGuests(spec.deck) ||
      state.y !== undefined ||
      Math.abs(state.speed) > 1.2 ||
      besideIt({ ...state, w: spec.w, d: spec.d }, me) > 1.9
    )
      continue;
    out.push({
      kind: 'deck',
      id: `deck:join:${id}`,
      target: id,
      label: spec.label,
      detail: `${name} is aboard`,
      verb: spec.deck.low ? 'Get in' : 'Go aboard',
      blocked: null,
      x: state.x,
      z: state.z,
    });
  }
  for (const v of ctrl.getTransitVehicles()) {
    const gap = besideIt({ x: v.x, z: v.z, yawRad: v.yawRad, w: v.w, d: v.d }, me);
    if (gap > 2.6 || Math.abs(v.speed) > 0.7) continue;
    out.push({
      kind: 'deck',
      id: `deck:transit:${v.id}`,
      target: v.id,
      label: `${v.label} (${v.route})`,
      detail: v.fare > 0 ? `Stopped at ${v.stopLabel ?? 'curb'} · Fare $${v.fare}` : `Stopped at ${v.stopLabel ?? 'curb'} · Free`,
      verb: `Board ${v.label}`,
      blocked: null,
      x: v.x,
      z: v.z,
    });
  }
  for (const t of ctrl.getLooseThings()) {
    if (t.kind === 'item' && far(t) <= reach(REACH.item))
      out.push({
        id: `item:${t.id}`,
        kind: 'item',
        label: t.label,
        verb: 'Pick up',
        x: t.x,
        z: t.z,
        blocked: null,
        target: t.id,
        ...(game.options(game.player.id, { action: 'timber.split' }).length && /\blog\b/i.test(t.label) ? { more: 'Cut up…' } : {}),
      });
    if (t.kind === 'shards' && far(t) <= reach(REACH.item))
      out.push({
        id: `shards:${t.id}`,
        kind: 'shards',
        label: t.label,
        detail: 'Sweep up the broken pieces',
        verb: 'Sweep up',
        x: t.x,
        z: t.z,
        blocked: null,
        target: t.id,
      });
    // Riding needs a view that moves.
    const open = t.id.startsWith(PUBLIC_BOAT);
    const isCargo = t.id.startsWith('cargo:');
    const gap = t.spec?.deck ? besideIt(t, me) : far(t) - t.d / 2;
    if (t.kind === 'vehicle' && t.spec && !everything && gap <= (t.spec.deck ? 1.9 : 1.4)) {
      const cargoDetail = isCargo
        ? (() => {
            const uid = t.id.slice('cargo:'.length);
            const cv = cargoOf(game.world)[uid];
            const def = cv && cargoDef(game, cv.kind);
            if (!def) return undefined;
            const kg = cargoWeightKg(game, uid);
            const items = Object.entries(containerContents(game, cargoContainerId(uid))).filter(([, n]) => n > 0);
            const list = items
              .slice(0, 2)
              .map(([id, n]) => `${n} ${game.content.items.get(id)?.label.toLowerCase() ?? id}`)
              .join(', ');
            return items.length ? `${kg} / ${def.maxKg} kg · ${list}` : `Empty · holds ${def.maxKg} kg`;
          })()
        : undefined;
      out.push({
        id: `vehicle:${t.id}`,
        kind: 'vehicle',
        label: open || isCargo || t.spec.animal ? t.label : `Your ${t.label.toLowerCase()}`,
        ...(isCargo && cargoDetail
          ? { detail: cargoDetail, more: 'Cargo…' }
          : t.spec.mode.startsWith('hired')
            ? { detail: 'Hired by the minute' }
            : {}),
        verb:
          isCargo && t.spec.mode === 'handcart'
            ? 'Pull'
            : t.spec.deck && !t.spec.deck.low && !t.spec.deck.cab && !t.spec.deck.team
              ? 'Go aboard'
              : t.spec.by
                ? 'Get in'
                : ['car', 'lorry', 'steam-wagon', 'hauler', 'digger', 'ox-cart', 'cart'].includes(t.spec.mode)
                  ? 'Drive'
                  : 'Ride',
        x: t.x,
        z: t.z,
        blocked: isCargo ? null : (wreckOf(game, t.id) ?? rideBlocked(game, t.spec)),
        target: t.id,
        spec: t.spec,
      });
    }
  }
  // At the front or the back of anything on wheels: hands on it, and it moves.
  const wheels = outdoors && !everything && me.posture === 'stand' && !hasTool(me.motion) ? ctrl.getShoving().inReach(me.x, me.z) : null;
  if (wheels) {
    const tired = game.stat(game.player.id, 'need.energy') < 4;
    const force = forceOf(game, game.player.id);
    out.push({
      id: `shove:${wheels.id}`,
      kind: 'shove',
      label: wheels.label,
      verb: 'Push or pull',
      x: wheels.x,
      z: wheels.z,
      blocked: tired ? 'You’re too tired.' : canShift(force, wheels.need) ? null : tooHeavy(wheels.need / force, wheels.braked),
      target: 'on',
    });
  }
  // Furniture they stand at and look at: hands on it, to move it.
  const piece = !everything && !ctrl.getPushing().hold ? ctrl.pieceInReach() : null;
  if (piece)
    out.push({
      id: 'shove:piece',
      kind: 'shove',
      label: piece.label,
      detail: piece.fallen ? 'It has fallen over' : 'To drag, lift or turn it',
      verb: piece.fallen ? 'Stand it up' : 'Take hold',
      x: piece.x,
      z: piece.z,
      blocked: null,
      target: 'piece',
    });
  for (const a of ctrl.getHerd()) {
    // Beside it counts, all along its length.
    if (far(a) > reach(1.15 + a.d / 2)) continue;
    const animal = animalsOf(game.world)[a.id];
    if (!animal) continue;
    out.push({
      id: `animal:${a.id}`,
      kind: 'animal',
      label: a.name,
      detail: `${animalCondition(animalNeeds(game, animal))}, ${animalFeeling(animal, game.player.id)}`,
      verb: 'Pet',
      x: a.x,
      z: a.z,
      blocked: null,
      target: a.id,
      more: 'More…',
    });
  }
  // The nearest top to put things on, while there is something in hand to put there.
  const inModRoom = outdoors && ctrl.getOpenWorld().houseAt(me.x, me.z, me.y)?.placeId === game.player.location;
  if (!outdoors || inModRoom) {
    const tops = ctrl.getSurfaces().map((s) => ({ s, gap: reachTo(s, me.x, me.z) }));
    const near = tops.filter((t) => t.gap <= reach(REACH.surface)).sort((a, b) => a.gap - b.gap);
    if (near.length && thingsToPutOn(game, near[0]!.s).length)
      for (const { s } of everything ? near : near.slice(0, 1))
        out.push({
          id: `surface:${s.id}`,
          kind: 'surface',
          label: s.label,
          verb: 'Put something on',
          x: s.x,
          z: s.z,
          blocked: null,
          target: s.id,
          surface: s,
        });
  }
  // Where you choose instead of walking, the water is one of the choices, and so is a boat on it.
  if (outdoors && everything) {
    const shore = ctrl.getOpenWorld().waterNear(me.x, me.z, 'swim', 30);
    const boat = ctrl.getLooseThings().find((t) => t.spec?.by === 'boat' && far(t) < 40);
    if (shore)
      out.push({
        id: 'water:swim',
        kind: 'water',
        label: 'The water',
        verb: 'Go for a swim',
        ...shore,
        blocked: swimOf(game, game.player.id).reason,
        target: 'core-life.swim',
      });
    const dive = diveOf(game, game.player.id);
    if (shore)
      out.push({
        id: 'water:dive',
        kind: 'water',
        label: 'Under the water',
        ...(dive.breath ? { detail: dive.breath.label } : {}),
        verb: 'Go diving',
        ...shore,
        blocked: dive.reason,
        target: 'core-life.dive',
      });
    if (boat)
      out.push({
        id: 'water:boat',
        kind: 'water',
        label: boat.label,
        verb: 'Take it out',
        x: boat.x,
        z: boat.z,
        blocked: rideBlocked(game, boat.spec!),
        target: 'core-life.boat-trip',
      });
  }
  if (outdoors && !everything && me.posture === 'stand')
    for (const o of ctrl
      .getOpenWorld()
      .near(me.x, me.z, 3)
      .flatMap((c) => c.objects))
      // A bench with something to do at it already has its own entry.
      if (o.kind === 'bench' && far(o) <= REACH.seat && !zone.stations.some((s) => Math.hypot(s.x - o.x, s.z - o.z) < 1.2))
        out.push({ id: `seat:${o.id}`, kind: 'seat', label: 'Bench', verb: 'Sit', x: o.x, z: o.z, blocked: null });

  // Doors first: it's what you walked up for. Then whatever is closest. Where you choose from a list, things to
  // do come before things to pick up.
  const order = {
    station: 0,
    held: 0,
    shove: 5,
    structure: 1.5,
    water: 4,
    sunken: 0,
    landmark: 0.5,
    civic: 0.45,
    hazard: 0.1,
    industry: 0.3,
    workshop: 0.25,
    sanitation: 0.28,
    gathering: 0.22,
    business: 0.26,
    justice: 0.25,
    ceremony: 0.28,
    barn: 0.26,
    caravan: 0.24,
    rail: 0.22,
    external: 0.2,
    isru: 0.4,
    hydro: 0.35,
    adrift: 0,
    person: 0,
    spar: 0.2,
    foe: 8,
    teach: 6,
    way: 0,
    deck: 0,
    drone: 0,
    hatch: 0,
    seat: 0,
    bed: 0,
    lamp: 1,
    well: 1,
    tree: 3,
    plant: 5,
    plot: 12,
    house: 2,
    ladder: 1,
    pole: 1,
    'gas-valve': 1,
    manhole: 1,
    plumbing: 1,
    land: 14,
    fish: 2,
    vehicle: 0,
    door: 0,
    'door-toggle': 1,
    animal: 0,
    surface: 100,
    shards: 150,
    item: 200,
  } as const;
  // The water is all along the bank: anything else in reach there is what you came for.
  const walking: Partial<Record<Interactable['kind'], number>> = {
    door: -100,
    // Getting in comes before leaning on it.
    shove: 3,
    surface: 50,
    fish: 20,
    tree: 0.3,
    plant: 1.2,
    plot: 6,
    house: 1.5,
    landmark: 0.2,
    civic: 0.2,
    hazard: -10,
    industry: 0.1,
    workshop: 0.05,
    sanitation: 0.08,
    gathering: 0.04,
    business: 0.06,
    justice: 0.05,
    ceremony: 0.07,
    barn: 0.05,
    caravan: 0.04,
    rail: 0.03,
    external: 0.02,
    'door-toggle': 8,
    isru: 0.15,
    hydro: 0.15,
    land: 9,
  };
  // Source-neutral external interactables registered by optional packs & add-ons.
  const currentPlace = game.world.places[game.player.location];
  if (currentPlace) {
    const furnIds = furnitureInPlace(game, currentPlace.id).map((f) => f.id);
    const outside = ctrl.isOutside;
    const activeHouseRoom = outside ? ctrl.getOpenWorld().houseAt(me.x, me.z, me.y) : null;
    const isOutdoors = outside && !activeHouseRoom;
    const roomId = activeHouseRoom ? activeHouseRoom.roomId : outside ? null : (ctrl.getZone()?.room.id ?? null);
    const roomKind = activeHouseRoom
      ? activeHouseRoom.kind
      : outside
        ? null
        : (ctrl.getZone()?.plan?.templateKind ?? ctrl.getZone()?.room.kind ?? null);
    const extList = externalInteractablesOf({
      game,
      placeId: currentPlace.id,
      roomId,
      roomKind,
      isOutdoors,
      actorId: game.player.id,
      placeTags: currentPlace.tags,
      furnitureIds: furnIds,
      actorAge: game.player.age,
    });
    for (const ext of extList) {
      out.push({
        id: `ext:${ext.id}`,
        kind: 'external',
        label: ext.label,
        ...(ext.say ? { detail: ext.say } : {}),
        verb: ext.verb ?? 'Use',
        x: me.x,
        z: me.z,
        blocked: null,
        target: ext.id,
      });
    }
  }
  // Nearby hinged exterior doors (modular buildings & player-built houses) can be opened/closed with [E].
  if (ctrl.isOutside && !ctrl.flying && !ctrl.swimming) {
    const ow = ctrl.getOpenWorld();
    const modDoors = ow.modularDoorsNear(me.x, me.z, 2.2);
    const seen = new Set<string>();
    for (const md of modDoors) {
      if (seen.size >= 1) break;
      seen.add(md.key);
      const isOpen = ow.isDoorOpen(md.key) || !ow.isDoorClosed(md.key);
      out.push({
        id: `door-toggle:${md.key}`,
        kind: 'door-toggle',
        label: isOpen ? 'Door (open)' : 'Door (closed)',
        detail: isOpen ? 'Swing the door shut' : 'Swing the door open',
        verb: isOpen ? 'Close door' : 'Open door',
        x: md.x,
        z: md.z,
        blocked: null,
        target: md.key,
      });
    }
    if (seen.size === 0) {
      const hDoor = ow.houseDoorsNear(me.x, me.z, 2.2)[0];
      if (hDoor) {
        const isOpen = ow.isDoorOpen(hDoor.key);
        out.push({
          id: `door-toggle:${hDoor.key}`,
          kind: 'door-toggle',
          label: isOpen ? 'House door (open)' : 'House door (closed)',
          detail: isOpen ? 'Close the front door' : 'Open the front door',
          verb: isOpen ? 'Close door' : 'Open door',
          x: hDoor.x,
          z: hDoor.z,
          blocked: null,
          target: hDoor.key,
        });
      }
    }
  }
  // What has fallen over comes before whatever fell out of it.
  const rank = (i: Interactable) => (everything ? order[i.kind] : (walking[i.kind] ?? 0)) + far(i) - (i.target === 'piece' && piece?.fallen ? 2 : 0);
  const inWalkableHouse = outdoors ? ctrl.getOpenWorld().houseAt(me.x, me.z, me.y) : null;
  const outdoorOnlyKinds = new Set<Interactable['kind']>([
    'gas-valve',
    'manhole',
    'pole',
    'tree',
    'plant',
    'plot',
    'water',
    'sunken',
    'fish',
    'vehicle',
    'caravan',
    'rail',
    'well',
    'lamp',
    'landmark',
    'land',
    'plumbing',
    'isru',
    'hydro',
    'barn',
  ]);
  const seenIds = new Set<string>();
  const seenPairs = new Set<string>();
  const cleaned = out.filter((item) => {
    if (seenIds.has(item.id)) return false;
    seenIds.add(item.id);
    // Strict indoor/outdoor prompt isolation: standing inside a walkable building hides street/utility prompts outside walls.
    if (inWalkableHouse && outdoorOnlyKinds.has(item.kind)) return false;
    const pairKey = everything && item.kind === 'station' ? item.id : `${item.kind}|${item.label}|${item.verb}`;
    if (seenPairs.has(pairKey)) return false;
    seenPairs.add(pairKey);
    return true;
  });
  return cleaned.sort((a, b) => rank(a) - rank(b));
}
