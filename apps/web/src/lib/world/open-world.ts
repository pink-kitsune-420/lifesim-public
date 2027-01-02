import { allLayoutsStamp, type Belongings } from './arranged-room';
import { justFell } from './tipping';
import { SpatialGrid } from './spatial-grid';
import { buildingHazardOverlays, brigadeRigParts } from './hazard-props';
import { gatheringParts } from './gathering-props';
import { ceremonyPropParts } from './ceremony-props';
import { caravanVehicleParts } from './caravan-props';
import { asPowered, highLines, powerLook, powerObject, relit, strungObject, underLine, type Strung } from './power-scene';
import { GAS_SIZES, isGasProp } from './gas-props';
import { asGassed, gasLook, gasStands, streetGas, type GasValveSpot } from './gas-scene';
import { isPowerProp, POWER_SIZES, serviceDropParts } from './power-props';
import type { PoleSpec, WireSpanSpec } from './line-climb';
import { buildingClimateParts } from './climate-props';
import { buildingDrainageParts, isWaterProp, WATER_SIZES } from './water-props';
import { getInteriorDetail, type InteriorDetail } from '../display';
import type { ActivityStation } from './activity-stations';
import type { HouseFurnished, HouseRoomZone } from './house-furnish';
import { drawDesign, type DrawnDesign } from './furniture-parts';
import { houseLook, usualBook, withHouses, type Book } from './house-scene';
import type { LadderSpec } from './house-climb';
import { asPiped, streetWater, waterLook, waterObject, waterStands, type PlumbingSpot, type StreetManhole, type UnderStreet } from './water-scene';
import { layAirfieldPaving } from './airfield-props';
import { trueSizes, type BigBuilding, type TrueSize } from './true-sizes';
import { findPuddles, type Puddle } from './puddles';
import { biomeTreeKind, fruited, plantPatch, speck, type Left } from './plants';
import { growing, hashed, shedsAt, lookKey, lookOf, seasonalGround, seasonalParts, type Look } from './seasonal';
import { AFLOAT, depthOf, stopsIn, type GoingBy } from './in-water';
import { cleared, goneNow } from './small-parts';
import { furnishWater, type SeaKind } from './sea-floor';
import { fishingBoat } from './boat-parts';
import { brokenParts } from './broken-things';
import {
  designStamp,
  ownedDesigns,
  activeCaravansOf,
  brokenThings,
  businessesOf,
  civicStreetOf,
  cutTrees,
  exteriorDoor,
  facilitiesOf,
  HOUSE_UNIT,
  householdsStateOf,
  incidentAt,
  inferCivicEraStyle,
  inferVehicleEra,
  JUSTICE_THEMES,
  paddocksOf,
  sanitationAtDistrict,
  townLifeOf,
  WORKSHOP_THEME,
  type BrigadeStyle,
  type BusinessKind,
  type CivicEraStyle,
  type FacilityKind,
  type IndustryEra,
  type SanitationEra,
  type SanitationKind,
  type VehicleEra,
  BUILTIN_SCALE_TRADITIONS,
  SCALE_TRADITIONS_FLAG,
  architectureForTradition,
  isStandardTradition,
  resolveBuildingTraditionForWorld,
  resolveDistrictTraditionForWorld,
  worldScaleModeFromWorld,
  type ArchitectureMetrics,
  type FurnitureFitTag,
  type ScaleTraditionDef,
  blueprintFor,
  externalBuildingExtensionsOf,
  inferBuildingCategory,
  type BuildingArchetypeId,
  type BuildingBlueprint,
  type BuildingCategory,
  patchId,
  picked,
  plantAt,
  WILD_PLANTS,
  type Habitat,
  type WildPlant,
  spotId,
  treeId,
  type TreeHit,
  CHUNK_METRES,
  distanceTo,
  districtKitOf,
  hasTerrainEditsInChunk,
  landPatch,
  lineAt,
  METRES_PER_UNIT,
  parseTerrainCellKey,
  TERRAIN_CELL_M,
  TERRAIN_CHUNK_METRES,
  TERRAIN_LAYER_HEIGHT_M,
  terrainChunkDeltasOf,
  terrainChunkSignature,
  terrainSurfaceOffsetAt,
  undergroundFloorAt,
  WORLD_CHUNK_SIZE,
  missionOf,
  RIVER_HALF_WIDTH,
  carriageWidth,
  drivenBands,
  laneYaw,
  onRoad,
  roadKind,
  roadsOf,
  roadWidth,
  roomsOfPlace,
  samplePath,
  stripsOf,
  worldMapChunkDb,
  type GroundLand,
  type LandPatch,
  type RoadKind,
  type SurfaceLandmarkKind,
  type TownLayout,
  type PowerMap,
  streetsOver,
  type WorldMapChunk,
  caveId,
  gridOf,
  housesOf,
  houseBox,
  lampsIn,
  gasEraOf,
  gasNetOf,
  mainsOf,
  telecomEraOf,
  waterNetOf,
  type GasDef,
  type GasEra,
  type GasMap,
  type WaterDef,
  type WaterMap,
} from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import { CAR_COLORS } from './street-traffic';
import {
  asBoard,
  hashText,
  DEFAULT_PROP_COLORS,
  box,
  buildProp,
  cyl,
  seededRandom,
  shade,
  turnParts,
  type PropKind,
  type PropPart,
  type WallFinish,
} from './prop-parts';
import { buildCaveMouth, buildCrag, buildRuinWall, buildStandingStone, CAVE, mountainGround, TREE_LINE, upMountain } from './wild-things';
import { buildCraft, buildCrystalSpire, buildGrownHouse, buildOutpostDome } from './space-props';
import { launchAnim } from './launch-anim.svelte';
import { padRocketSpecFor, rocketPadAssemblyParts, type RocketPadSpec } from './rocket-props';
import { buildScrapGate, buildScrapWall, buildWatchtower, buildWornBuilding } from './ruined-buildings';
import { buildFutureBuilding, FUTURE_PLACES, FUTURE_SHOP } from './future-buildings';
import {
  buildRailDepotCanopyAccents,
  buildRailTrackSlabs,
  RAIL_CORRIDOR_Z_OFFSET,
  RAIL_DEPOT_SETBACK,
  railEraForKit,
  type RailEra,
} from './rail-props';
import { buildTransitStopParts, buildTransitStopsForMapChunk, transitModeForKit, type TransitStop } from './transit-lines';
import { chimneyTop, isDressed } from './house-fronts';
import { hasStreetSigns, streetSignPost } from './sign-painting';
import { buildBarn, buildGateArch, buildTower, buildTownWall, GATE_OPENING } from './medieval-buildings';
import {
  buildFarHull,
  buildMidFacade,
  buildModularInterior,
  buildNearModularShell,
  modularDoorSpecs,
  perimeterWallSolids,
  type ModularDoorSpec,
  type ModularInteriorResult,
} from './modular-building';
import type { ChunkCoord, ChunkStreamer, WorldAABB, WorldVec3 } from './world-interfaces';

/**
 * The walkable city, generated from the same chunks the map draws. One map unit is 0.375 m, so a chunk is 192 m
 * across. East is +X and south is +Z, matching the map.
 */
export { CHUNK_METRES, METRES_PER_UNIT, RIVER_HALF_WIDTH, samplePath };

/** Small things that a tree flattens or takes down with it. */
const THINGS = new Set<string>(['street-lamp', 'signpost', 'bench', 'fence', 'hydrant']);
const TREES = new Set<string>(['tree', 'pine', 'oak', 'birch', 'dead-tree', 'palm', 'cypress', 'willow', 'dome-flora']);
export const isTree = (o: { kind: string }): boolean => TREES.has(o.kind);

export interface SignPlate {
  text: string;
  /** What it is made and lettered like: see `sign-painting.ts`. */
  kit: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  /** Thickness of the board, and whether it faces east and west instead of north and south. */
  t: number;
  across?: true;
}

export interface OutdoorObject {
  id: string;
  kind: PropKind | 'building' | 'boat' | 'lighthouse' | 'awning' | 'crag' | 'cave' | 'old-stone' | 'wire' | 'site' | SeaKind;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  parts: PropPart[];
  /** The colour of the leaves lying under it. */
  sheds?: string;
  /** Flowers and bushes: the ground they stand in, which settles what they are. */
  habitat?: Habitat;
  /** What grows wild there now. */
  plant?: WildPlant;
  /** That bush with nothing on it. */
  bare?: PropPart[];
  solid: boolean;
  /** Modular player-built house: plinth slope fall in metres, enabling per-piece cutaway in 2D and 3D. */
  houseFall?: number;
  /** Optional non-standard storey height in metres for player-built houses. */
  houseStoreyH?: number;
  /** Unified modular building blueprint backing exterior shell, LOD, and interior room layout. */
  blueprint?: BuildingBlueprint;
  /** 3-tier LOD & lazy interior builders for modular buildings. */
  lod?: {
    far: PropPart[];
    mid: PropPart[];
    nearBuilder?: () => PropPart[];
    interiorBuilder?: (own?: Belongings) => ModularInteriorResult;
  };
  /** Shown on the sign of a venue. */
  label?: string;
  placeId?: string;
  /** It stands on nothing: no shadow under it, and no floor plan left of it when it makes way. */
  afloat?: true;
  /** Boards on it with something written on, seen from both sides: where each hangs, measured from the thing itself. */
  plates?: SignPlate[];
  /** A stretch of electric line. */
  strung?: Strung;
  /** A lamp that isn't burning tonight. */
  unlit?: true;
  /** Where this is shot at from. */
  stand?: { x: number; z: number };
}

export interface OutdoorDoor {
  placeId: string;
  label: string;
  x: number;
  z: number;
  /** Open-air venues are entered by walking into them. */
  openAir: boolean;
  /** Out in the country. It only becomes a place in the game when someone first goes in. */
  wild?: boolean;
  /** The ground an open-air venue covers. */
  area?: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Dug ground kept for growing things in. */
  garden?: { x: number; z: number };
}

/** A great field. What stands in it changes with the days, so it is drawn apart from the ground it lies on. */
export interface OutdoorField {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface OutdoorChunk {
  key: string;
  cx: number;
  cy: number;
  title: string;
  /** The part of town it is. */
  district?: string;
  /** The power station or waterworks that stands on it. */
  works?: string;
  /** What its streets have under them. */
  under?: UnderStreet;
  /** Part of the town, with streets and houses. */
  town: boolean;
  /** Optional east-west railway corridor & station depot for rail-era chunks. */
  railCorridor?: { era: RailEra; ox: number; z: number; depotX: number; depotZ: number; label: string };
  /** Era-matched physical roadside public transit stops. */
  transitStops?: TransitStop[];
  /** An old town or village rather than a modern one, and whether it has walls. */
  old?: 'walls' | 'open';
  /** The time of year it is dressed for, where there are seasons. */
  season?: Look['season'];
  /** Flat ground pieces in paint order. */
  ground: PropPart[];
  objects: OutdoorObject[];
  doors: OutdoorDoor[];
  solids: WorldAABB[];
  /** The same in another version of this tile: they differ in nothing but the cars parked there. */
  still?: object;
  /** Water in chunk-independent world metres; null when dry. */
  water: { river: [number, number][] | null; sea: [number, number][] | null; lakes: [number, number][][]; all: boolean };
  /** Jetties and quays: dry footing over the water. */
  piers: { x: number; z: number; w: number; d: number }[];
  /** Boats anyone may take out, where they are tied up. */
  moorings: { id: string; x: number; z: number; yaw: number; what: string }[];
  /** Wrecks and ruins on the bottom, by where their middle is. */
  sunken: { id: string; x: number; z: number; what: 'wreck' | 'ruin' | 'boat' }[];
  /** Where you can cross the water. */
  bridges: { x: number; half: number }[];
  /** The only floor there is, where a town hangs in space; null on solid ground. */
  deck: { x: number; z: number; w: number; d: number }[] | null;
  fields: OutdoorField[];
  /** Whether a point is on a road, a path or paving, give or take some metres. */
  onWay: (x: number, z: number, within: number) => boolean;
  /** Which of those a point is on, if any: `road` is where the traffic goes. */
  wayAt: (x: number, z: number) => 'road' | 'pavement' | 'path' | null;
  /** Hollows that fill up when it rains. */
  puddles: Puddle[];
  /** The small wild things about here, by kind. */
  wild: readonly string[];
  /** Its hills, with the ground they lift as it lies in the world; null when it is flat. */
  land: { patch: LandPatch; ground: PropPart[] } | null;
  /** Excavated surface openings (`layer === 0 && depthMm < -50`) punched out of base turf/ground slabs. */
  terrainHoles?: { x0: number; z0: number; x1: number; z1: number }[];
  /** Climbable ladders and scaffolds on player-built houses. */
  ladders?: LadderSpec[];
  /** Exterior doors on player-built houses (swung open when walked through). */
  houseDoors?: { key: string; x: number; z: number }[];
  /** Interactive furniture stations inside walked-in modular houses. */
  houseStations?: ActivityStation[];
  /** Closed rooms inside walked-in modular houses for live room detection. */
  houseRooms?: HouseRoomZone[];
  /** What stands in them, by house. */
  houseFurnished?: ReadonlyMap<string, HouseFurnished>;
  /** Chimney pot world positions for gentle rising smoke puffs. */
  chimneys?: { x: number; y: number; z: number; placeId?: string }[];
  /** Climbable street utility & telegraph poles. */
  poles?: PoleSpec[];
  /** Overhead wire spans connecting street poles (power, insulated cable/fibre, telegraph). */
  wireSpans?: WireSpanSpec[];
  /** Street gas shutoff valves and exterior building gas meters. */
  gasValves?: GasValveSpot[];
  /** Explorable surface landmarks and projected History Simulator ruins on this tile. */
  surfaceLandmarks?: { id: string; label: string; kind: SurfaceLandmarkKind; x: number; z: number }[];
  /** On-site ISRU refinery or Crystal-Aether Crucible stations on this tile. */
  isruStations?: { id: string; label: string; arcane: boolean; x: number; z: number }[];
  /** Built-in hydroponic grow bays or moonlit ley-terrariums inside completed habitat domes. */
  hydroBays?: { id: string; label: string; arcane: boolean; x: number; z: number }[];
  /** Active static or player-built launch pads carrying rocket stacks or Aether-Barques. */
  launchPads?: { id: string; x: number; y: number; z: number; spec: RocketPadSpec }[];
  /** Interactive civic props (notice boards, curfew beacons, trade stalls, faction banners). */
  civicProps?: {
    id: string;
    kind: 'notice-board' | 'law-post' | 'trade-stall' | 'banner-pole';
    label: string;
    areaName: string;
    x: number;
    z: number;
  }[];
  /** Active building fire, damp/gutter, char, and dispatched brigade sites on this tile. */
  hazardSites?: HazardSite[];
  /** Era-matched extraction, processing, manufacturing, and warehouse facilities on this tile. */
  industrySites?: IndustrySite[];
  /** Era-matched vehicle maintenance, tuning, and manufacturing workshops on this tile. */
  workshopSites?: WorkshopSite[];
  /** Era-matched cesspits, privies, septic vaults, and sewage treatment works on this tile. */
  sanitationSpots?: SanitationSpot[];
  /** Scheduled Sunday Market Day stalls and Thursday Council Debate podiums on this tile. */
  gatheringSpots?: GatheringSpot[];
  /** Player-owned or leased business signboards and staff shift anchors on this tile. */
  businessSpots?: BusinessSpot[];
  /** Era-matched courts, magistrate notice pillars, constable desks, ward obelisks, and tribunal kiosks. */
  justiceSpots?: JusticeSpot[];
  /** Scheduled era-matched ceremony arches & celebratory banquet tables. */
  ceremonySpots?: CeremonySpot[];
  /** Era-matched barns & livestock paddocks on this tile. */
  barnSpots?: BarnSpot[];
  /** Active visiting inter-district trade caravans / convoys on this tile. */
  caravanSpots?: CaravanSpot[];
}

export interface BarnSpot {
  id: string;
  paddockId: string;
  name: string;
  era: IndustryEra;
  district: string;
  pastureQuality: number;
  manureStored: number;
  x: number;
  y: number;
  z: number;
}

/** How much longer a wagon train is with its oxen before it. */
const TEAM_ROOM = 2.2;
export interface CaravanSpot {
  id: string;
  caravanId: string;
  label: string;
  era: IndustryEra;
  toDistrict: string;
  escortReward: number;
  /** Its animals stand hitched up before it. */
  team?: true;
  x: number;
  y: number;
  z: number;
}

export interface CeremonySpot {
  id: string;
  era: CivicEraStyle;
  label: string;
  venueId: string;
  district: string;
  guests: string[];
  x: number;
  y: number;
  z: number;
}

export interface JusticeSpot {
  id: string;
  era: CivicEraStyle;
  label: string;
  district: string;
  placeId: string;
  x: number;
  y: number;
  z: number;
}

export interface BusinessSpot {
  id: string;
  businessId: string;
  kind: BusinessKind;
  name: string;
  placeId: string;
  district: string;
  era: IndustryEra;
  open: boolean;
  staffCount: number;
  x: number;
  y: number;
  z: number;
}

export interface GatheringSpot {
  id: string;
  kind: 'market-day' | 'council-debate';
  label: string;
  venueId: string;
  district: string;
  x: number;
  y: number;
  z: number;
}

export interface SanitationSpot {
  id: string;
  siteId: string;
  district: string;
  era: SanitationEra;
  kind: SanitationKind;
  label: string;
  fill: number;
  stage: 0 | 1 | 2 | 3;
  odor: number;
  overflowing: boolean;
  x: number;
  y: number;
  z: number;
  /** The top of the pipe that its gas burns off at. */
  vent: { x: number; y: number; z: number };
}

export interface WorkshopSite {
  id: string;
  era: VehicleEra;
  label: string;
  district: string;
  x: number;
  y: number;
  z: number;
}

export interface IndustrySite {
  id: string;
  facilityId: string;
  kind: FacilityKind;
  era: IndustryEra;
  label: string;
  status: string;
  x: number;
  y: number;
  z: number;
  /** Where its smoke comes out: the top of its stack, or the ridge of its roof. */
  vent: { x: number; y: number; z: number };
}

export interface HazardSite {
  id: string;
  kind: 'place' | 'house';
  placeId?: string;
  houseId?: string;
  label: string;
  x: number;
  y: number;
  z: number;
  h: number;
  fire: number;
  damp: number;
  gutterBlocked: boolean;
  charred: number;
  brigade?: { style: BrigadeStyle; rx: number; rz: number; spraying: boolean };
}

const GRASS = '#86ae70';
const GRASS_CITY = '#a9b89a';
/** Between the towers nothing is left to grow. */
const DECK = '#87939b';
/** A road of the same shape, wet and dark, with its lines lit. */
const laterRoad = (kind: RoadKind): RoadKind => ({ ...kind, surface: '#3d4653', side: '#76828f', ...(kind.line ? { line: '#46d3ff' } : {}) });
const industrialRoad = (kind: RoadKind): RoadKind => {
  const { line: _line, ...rest } = kind;
  return { ...rest, surface: '#5c534a', side: '#83786d' };
};
const solarpunkRoad = (kind: RoadKind): RoadKind => ({ ...kind, surface: '#5a6b65', side: '#b8cbb0', ...(kind.line ? { line: '#f0fdf4' } : {}) });
const arcaneRoad = (kind: RoadKind): RoadKind => {
  const { line: _line, ...rest } = kind;
  return { ...rest, surface: '#9b968a', side: '#d2ccbe' };
};
/** Posts at the corners with the names of both streets on. */
function streetSigns(
  chunk: WorldMapChunk,
  junctions: ReturnType<typeof roadsOf>['junctions'],
  objects: readonly OutdoorObject[],
  doors: readonly OutdoorDoor[],
): OutdoorObject[] {
  const kit = chunk.kit ?? 'modern';
  if (!chunk.curated || chunk.deck || !hasStreetSigns(kit)) return [];
  const U = METRES_PER_UNIT;
  const nameOf = (axis: 'x' | 'y', at: number) => {
    const local = at / U - (axis === 'x' ? chunk.cy : chunk.cx) * WORLD_CHUNK_SIZE;
    return chunk.roads.find((r) => (axis === 'x' ? r.y1 === r.y2 && Math.abs(r.y1 - local) < 4 : r.x1 === r.x2 && Math.abs(r.x1 - local) < 4))?.name;
  };
  const free = (x: number, z: number) =>
    !objects.some((o) => (o.solid || o.kind === 'building') && Math.abs(o.x - x) < o.w / 2 + 0.5 && Math.abs(o.z - z) < o.d / 2 + 0.5) &&
    !doors.some((q) => !q.openAir && Math.abs(q.x - x) < 1.3 && Math.abs(q.z - z) < 1.6);
  return junctions.flatMap((j, i) => {
    const [across, down] = [nameOf('x', j.z), nameOf('y', j.x)];
    if (!across || !down) return [];
    // On the far pavement, where the picture from the side shows it, or on the next corner that has room.
    const spot = (
      [
        [1, -1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ] as const
    )
      .map(([a, b]) => ({ x: j.x + a * (j.hx + 0.7), z: j.z + b * (j.hz + 0.7) }))
      .find((s) => free(s.x, s.z));
    if (!spot) return [];
    const { parts, plates } = streetSignPost(kit, across, down);
    return [{ id: `${chunk.key}:street-sign:${i}`, kind: 'signpost' as const, ...spot, y: 0, w: 0.3, d: 0.3, h: 3, parts, plates, solid: true }];
  });
}

/** One nobody has mended for months: pale, cracked, its lines worn off. */
const wornRoad = (kind: RoadKind): RoadKind => ({ ...kind, surface: '#74757a', side: '#a5a294', ...(kind.line ? { line: '#a19d8e' } : {}) });
const ZEBRA = '#f3efe4';
/** How high a kerb stands above the road (m). */
const KERB = 0.06;
/** What the driven part of a road and what lies beside it are laid with. */
const ROAD_FINISH: Partial<Record<string, WallFinish>> = {
  cobbled: 'setts',
  'high-street': 'setts',
  'dirt-road': 'earth',
  'cart-track': 'earth',
  trail: 'earth',
  greenway: 'earth',
  alley: 'flags',
  promenade: 'flags',
};
export function roadFinish(kind: RoadKind, kit?: string): { surface?: WallFinish; side?: WallFinish } {
  // Decks and poured streets have no joints.
  if (kit === 'sci-fi' || kit === 'station') return {};
  const laid = ROAD_FINISH[kind.id];
  const surface = laid ?? (kit === 'industrial' || kit === 'steampunk' ? 'setts' : kit === 'arcane' ? 'flags' : 'asphalt');
  return { surface, side: stripsOf(kind).some((s) => s.use === 'pavement') ? 'flags' : 'earth' };
}
/** Over how many metres a road draws in where it leaves town. */
const TAPER = 24;
const WATER = '#5fa3c4';
export const LAKE_LIGHT = '#74b4d1';
const BEACHES = ['#c9bf9d', '#e3d3a4', '#cdbf92'];
/** Which part of the ground of a tile this is: the water, the beach round it, or anything else. */
export const groundPartOf = (p: PropPart): 'water' | 'beach' | 'land' =>
  p.c === WATER || p.c === LAKE_LIGHT ? 'water' : BEACHES.includes(p.c) ? 'beach' : 'land';
/** Light panelling, so that a station doesn't look like a street at night. */
const STATION_SHELLS = ['#a9b5c0', '#98a5b3', '#b7bfc6'];
/** The ship players live in. */
const SHIP_PAINT = { hull: '#d9dde0', trim: '#c8743c', light: '#8fe3ff' };
/** Grass is not green there. Water, sand, stone and paving look much as they do anywhere. */
const otherHues = new Map<string, string>();
function otherGround(c: string, land?: GroundLand): string {
  const key = `${c}:${land?.grass ?? ''}`;
  let to = otherHues.get(key);
  if (!to) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
    const green = g > r && g > b * 1.08;
    const light = (n: string) => [1, 3, 5].reduce((sum, i) => sum + parseInt(n.slice(i, i + 2), 16), 0) / 765;
    if (green && land?.grass) to = shade(land.grass, Math.max(-0.4, Math.min(0.4, (light(c) - light(GRASS)) * 1.6)));
    else
      to = green ? `#${[g * 0.9, r * 0.66 + b * 0.2, g * 0.94].map((v) => Math.round(Math.min(255, v)).toString(16).padStart(2, '0')).join('')}` : c;
    otherHues.set(key, to);
  }
  return to;
}
/** Rocks turning over in the dark, a good way from anything: something for whoever is out there to see themselves move by. */
function strewRocks(chunk: WorldMapChunk, ox: number, oz: number, objects: OutdoorObject[]): void {
  const rnd = seededRandom(chunk.seed + 41);
  const kept = chunk.plots.map((p) => ({ x: ox + p.x * METRES_PER_UNIT, z: oz + p.y * METRES_PER_UNIT }));
  for (let i = 0; i < 11; i++) {
    const [x, z] = [ox + rnd() * CHUNK_METRES, oz + rnd() * CHUNK_METRES];
    const w = 1.2 + rnd() ** 2 * 6;
    const y = (rnd() - 0.5) * 44;
    if (kept.some((k) => Math.hypot(k.x - x, k.z - z) < 40 + w)) continue;
    const parts = buildProp('space-rock', w, w, DEFAULT_PROP_COLORS, chunk.seed + i * 97);
    objects.push({ id: `${chunk.key}:rock:${i}`, kind: 'space-rock', x, y, z, w, d: w, h: w, parts, solid: true, afloat: true });
  }
}
/** Plates to walk on, a rail along every edge that leads nowhere, and what holds it up below. */
function layDeck(deck: NonNullable<OutdoorChunk['deck']>, ground: PropPart[], objects: OutdoorObject[], key: string): void {
  deck.forEach((r, n) => {
    ground.push(slab(r.x, r.z, r.w, r.d, -0.03 + n * 0.002, DECK));
    for (let i = 1; i * 6 < r.w; i++) ground.push(slab(r.x - r.w / 2 + i * 6, r.z, 0.05, r.d, -0.02, '#74808a'));
    for (let i = 1; i * 6 < r.d; i++) ground.push(slab(r.x, r.z - r.d / 2 + i * 6, r.w, 0.05, -0.02, '#74808a'));
  });
  const PIECE = 4;
  for (const r of deck)
    for (const [along, side] of [
      ['x', -1],
      ['x', 1],
      ['z', -1],
      ['z', 1],
    ] as const) {
      const long = along === 'x' ? r.w : r.d;
      const count = Math.max(1, Math.round(long / PIECE));
      for (let i = 0; i < count; i++) {
        const at = ((i + 0.5) / count - 0.5) * long;
        const [x, z] = along === 'x' ? [r.x + at, r.z + (side * r.d) / 2] : [r.x + (side * r.w) / 2, r.z + at];
        // Open where the floor carries on, there or on the next tile.
        const [bx, bz] = along === 'x' ? [x, z + side * 0.6] : [x + side * 0.6, z];
        const edge =
          Math.floor(bx / CHUNK_METRES) !== Math.floor(r.x / CHUNK_METRES) || Math.floor(bz / CHUNK_METRES) !== Math.floor(r.z / CHUNK_METRES);
        if (edge || deck.some((q) => Math.abs(bx - q.x) < q.w / 2 && Math.abs(bz - q.z) < q.d / 2)) continue;
        const [w, d] = along === 'x' ? [long / count, 0.3] : [0.3, long / count];
        const inward = (k: number): [number, number] => (along === 'x' ? [0, -side * k] : [-side * k, 0]);
        const [ix, iz] = inward(0.16);
        objects.push({
          id: `${key}:rail:${objects.length}`,
          kind: 'awning',
          x,
          y: 0,
          z,
          w,
          d,
          h: 1.15,
          solid: true,
          parts: [
            { s: 'box', x: 0, y: 0, z: 0, w, h: 0.32, d, c: '#5a6778' },
            { s: 'box', x: ix, y: 0.16, z: iz, w: along === 'x' ? w : 0.05, h: 0.07, d: along === 'x' ? 0.05 : d, c: '#46d3ff', glow: true },
            { s: 'box', x: 0, y: 1.05, z: 0, w: along === 'x' ? w : 0.12, h: 0.1, d: along === 'x' ? 0.12 : d, c: '#dbe3ea' },
            {
              s: 'box',
              x: along === 'x' ? -w / 2 + 0.06 : 0,
              y: 0.32,
              z: along === 'z' ? -d / 2 + 0.06 : 0,
              w: 0.12,
              h: 0.73,
              d: 0.12,
              c: '#8d99a6',
            },
          ],
        });
      }
    }
}
/** Somewhere for a ship to come down: a dark plate with a ring of lights. */
function layPad(ground: PropPart[], x: number, z: number, w: number, d: number): void {
  ground.push(slab(x, z, w, d, 0.02, '#59636f'), slab(x, z, w - 0.8, d - 0.8, 0.04, '#c8743c'), slab(x, z, w - 1.4, d - 1.4, 0.06, '#4b5561'));
  for (let i = 0; i < 6; i++)
    for (const side of [-1, 1]) ground.push(slab(x + ((i + 0.5) / 6 - 0.5) * (w - 2), z + side * (d / 2 - 0.4), 0.5, 0.26, 0.08, '#dff6ff'));
}
/** Poles down one side of the streets that aren't the main one, the wires between them, and service drops to each house by a pole. */
function streetLines(
  chunk: WorldMapChunk,
  runs: ReturnType<typeof roadsOf>['runs'],
  objects: readonly OutdoorObject[],
  doors: readonly OutdoorDoor[],
  ruined: boolean,
  era: 'cable' | 'telegraph',
): { objects: OutdoorObject[]; poles: PoleSpec[]; wireSpans: WireSpanSpec[] } {
  const out: OutdoorObject[] = [];
  const polesOut: PoleSpec[] = [];
  const spansOut: WireSpanSpec[] = [];
  const district = chunk.districtId ?? '';
  const line = era === 'telegraph' ? `telegraph:${district}` : `mains:${district}`;
  const poleKind = era === 'telegraph' ? ('telegraph-pole' as const) : ('power-pole' as const);
  const strungKind = era === 'telegraph' ? ('telegraph' as const) : ('pole' as const);
  const free = (x: number, z: number) =>
    !objects.some((o) => (o.solid || o.kind === 'building') && Math.abs(o.x - x) < o.w / 2 + 0.35 && Math.abs(o.z - z) < o.d / 2 + 0.35) &&
    !doors.some((q) => !q.openAir && Math.abs(q.x - x) < 1.5 && Math.abs(q.z - z) < 2);
  for (const r of runs) {
    if (!r.kind.city || r.kind.main) continue;
    const alongX = r.axis === 'x';
    const side = roadWidth(r.kind) / 2 - 0.32;
    for (const span of r.spans) {
      const long = span.to - span.from;
      if (long < 12) continue;
      // Keep poles & spans scoped to one contiguous block span so wires never cut across intersections or buildings.
      const poles: { id: string; x: number; z: number; at: number }[] = [];
      const n = Math.max(1, Math.round((long - 5) / 27));
      for (let i = 0; i <= n; i++) {
        const want = span.from + 2.5 + ((long - 5) * i) / n;
        const at = [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6].map((o) => want + o).find((q) => {
          const p = onRoad(r, q, side);
          return q > span.from + 1 && q < span.to - 1 && free(p.x, p.z);
        }); // prettier-ignore
        if (at !== undefined) {
          const pos = onRoad(r, at, side);
          poles.push({ id: `${chunk.key}:pole:${polesOut.length + poles.length}`, ...pos, at });
        }
      }
      poles.forEach((p, i) => {
        const n = out.length;
        out.push(powerObject(p.id, poleKind, p.x, 0, p.z, alongX ? 0 : 1));
        polesOut.push({
          id: p.id,
          x: p.x,
          y: 0,
          z: p.z,
          topY: era === 'telegraph' ? 6.65 : 7.55,
          ...(era === 'cable' ? { commY: 5.5, powerY: 7.55 } : { commY: 6.65 }),
          kind: era === 'telegraph' ? 'telegraph' : 'power',
          district,
          alongX,
        });
        const next = poles[i + 1];
        // After the end some have come down for good.
        if (!next || next.at - p.at > 46 || (ruined && (n * 7) % 5 < 2)) return;
        const crossesBuilding = objects.some((o) => {
          if (o.kind !== 'building') return false;
          const minX = o.x - o.w / 2;
          const maxX = o.x + o.w / 2;
          const minZ = o.z - o.d / 2;
          const maxZ = o.z + o.d / 2;
          for (let k = 1; k <= 4; k++) {
            const t = k / 5;
            const sx = p.x + (next.x - p.x) * t;
            const sz = p.z + (next.z - p.z) * t;
            if (sx > minX && sx < maxX && sz > minZ && sz < maxZ) return true;
          }
          return false;
        });
        if (crossesBuilding) return;
        const end = (q: { x: number; z: number }) => ({ x: q.x, z: q.z, y: 0, alongX, kind: strungKind });
        out.push(strungObject(`${chunk.key}:wire:${n}`, { line, from: 0, to: 0, a: end(p), b: end(next) }));
        const dist = Math.hypot(next.x - p.x, next.z - p.z);
        if (era === 'telegraph') {
          spansOut.push({
            id: `${chunk.key}:span:tele:${n}`,
            line,
            kind: 'telegraph',
            poleAId: p.id,
            poleBId: next.id,
            a: { x: p.x, y: 6.65, z: p.z },
            b: { x: next.x, y: 6.65, z: next.z },
            sag: dist * 0.03,
            district,
          });
        } else {
          spansOut.push(
            {
              id: `${chunk.key}:span:cable:${n}`,
              line: `cable:${district}`,
              kind: 'cable',
              poleAId: p.id,
              poleBId: next.id,
              a: { x: p.x, y: 5.5, z: p.z },
              b: { x: next.x, y: 5.5, z: next.z },
              sag: dist * 0.034,
              district,
            },
            {
              id: `${chunk.key}:span:power:${n}`,
              line,
              kind: 'power',
              poleAId: p.id,
              poleBId: next.id,
              a: { x: p.x, y: 7.55, z: p.z },
              b: { x: next.x, y: 7.55, z: next.z },
              sag: dist * 0.028,
              district,
            },
          );
        }
      });
      if (ruined) continue;
      for (const p of poles) {
        const house = objects
          .filter((o) => o.kind === 'building' && o.h > 3.2 && Math.abs(o.x - p.x) < o.w / 2 + 5 && Math.abs(o.z - p.z) < o.d / 2 + 9)
          .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
        if (!house) continue;
        const parts = serviceDropParts({ x: p.x, y: 0, z: p.z }, house, era);
        out.find((o) => o.id === p.id)?.parts.push(...parts);
      }
    }
  }
  return { objects: out, poles: polesOut, wireSpans: spansOut };
}
const PLANKS = '#a07a52';
const SEAM = '#7d5838';

/** How much ground the things a town plan puts out take up. */
const STANDING: Record<string, [number, number]> = {
  ...POWER_SIZES,
  ...WATER_SIZES,
  ...GAS_SIZES,
  hangar: [17, 15],
  windsock: [0.3, 0.3],
  well: [1.8, 1.8],
  'market-cross': [2.2, 2.2],
  'market-stall': [2.8, 1.5],
  'hay-rick': [3.4, 3.4],
  cart: [1.6, 3],
  'wood-pile': [2.6, 0.7],
  'banner-pole': [0.4, 0.4],
  scarecrow: [0.7, 0.4],
  bench: [1.7, 0.55],
  'water-tank': [2.2, 2.2],
  planter: [2.6, 1.2],
  container: [6, 2.4],
  'fire-barrel': [0.7, 0.7],
  sandbags: [2.6, 0.7],
  'field-post': [1.1, 1.1],
  'cargo-stack': [5.6, 1.9],
  dish: [3.2, 3.2],
  shuttle: [20, 11],
  spire: [2.2, 2.2],
  'glow-pod': [0.6, 0.6],
  crater: [6.4, 6.4],
  floodlight: [0.9, 0.9],
  'antenna-tower': [2.2, 2.2],
  'solar-array': [3.4, 2.4],
  'basalt-mesa': [5.2, 4.4],
  'standing-crystal': [1.8, 1.8],
  'ley-stone': [1.9, 1.9],
  'ice-vent': [2.4, 2.4],
  'derelict-probe': [2.2, 2.2],
  'ruin-monolith': [2.8, 2.2],
  'surface-rover': [2.4, 4.8],
  'ley-carriage': [2.2, 4.2],
  'isru-refinery': [3.0, 2.4],
  'aether-crucible': [2.6, 2.6],
  barricade: [2.8, 0.9],
  'dead-bus': [2.5, 9.4],
  rubble: [2.8, 2.2],
};

const slab = (x: number, z: number, w: number, d: number, y: number, c: string, finish?: WallFinish): PropPart => ({
  s: 'box',
  x,
  y,
  z,
  w,
  h: 0.01,
  d,
  c,
  ...(finish ? { finish } : {}),
});

interface FacadeStyle {
  wall: string;
  roof: string;
  trim: string;
  awning?: string;
  floors: number;
  pitched?: boolean;
  shopfront?: boolean;
}

const FACADES: Record<string, FacadeStyle> = {
  home: { wall: '#d8a684', roof: '#8f5646', trim: '#fbf3e6', floors: 3, pitched: true },
  homes: { wall: '#cbb39a', roof: '#7c5a4c', trim: '#fbf3e6', floors: 4, pitched: true },
  hostel: { wall: '#8fb0bd', roof: '#4d6b78', trim: '#f5f1e6', floors: 3, pitched: true },
  cafe: { wall: '#e9d3b2', roof: '#7b523b', trim: '#6b4730', awning: '#c96f4a', floors: 2, shopfront: true },
  takeaway: { wall: '#ecc7a2', roof: '#8d4339', trim: '#7b3a31', awning: '#d9a13b', floors: 2, shopfront: true },
  pub: { wall: '#6f4c3b', roof: '#40291e', trim: '#d8b05f', awning: '#3f6147', floors: 2, pitched: true, shopfront: true },
  library: { wall: '#d9d1bf', roof: '#55677a', trim: '#f7f2e6', floors: 2 },
  college: { wall: '#b98a72', roof: '#5a4a48', trim: '#f2e8d6', floors: 3 },
  bank: { wall: '#cfd3d4', roof: '#59646f', trim: '#ffffff', floors: 3 },
  office: { wall: '#a9bccb', roof: '#4c5b6b', trim: '#e8f0f5', floors: 5 },
  clinic: { wall: '#edf3f3', roof: '#5f8f98', trim: '#7bbfc4', floors: 2 },
  hospital: { wall: '#eef2f2', roof: '#5f8f98', trim: '#d9605a', floors: 4 },
  gym: { wall: '#7f93a6', roof: '#3a4a5a', trim: '#e2704a', floors: 2, shopfront: true },
  dojo: { wall: '#ece0c8', roof: '#4f3b30', trim: '#8a4a3a', floors: 1, pitched: true },
  warehouse: { wall: '#93a0a8', roof: '#505d68', trim: '#d7dde0', floors: 2 },
  market: { wall: '#dcc6a0', roof: '#a0563f', trim: '#fff6e4', awning: '#4f8d74', floors: 1, shopfront: true },
};
const SHOP: FacadeStyle = { wall: '#dccfc0', roof: '#6a5c56', trim: '#f8f2e8', awning: '#4f8d8a', floors: 2, shopfront: true };
/** The same things as part of a house that can be opened: what is on its roof lifts off with that, the rest goes with the walls. */
const onOutside = (fittings: readonly PropPart[], bp: BuildingBlueprint): PropPart[] => {
  const top = bp.storeys * bp.storeyH;
  return fittings.map((p) => ({
    ...p,
    houseLayer: p.y >= top ? { level: bp.storeys, role: 'roof' } : { level: 0, role: 'wall', ext: true, facadeOnly: true },
  }));
};
const INFILL_WALLS = ['#d9b797', '#c9a08a', '#b9c2b0', '#d8cdb8', '#a8b4bd', '#c7927c', '#e0cba4', '#b7a6a0'];

/** A building facing +Z, origin at the middle of its footprint. */
export function buildFacade(w: number, d: number, style: FacadeStyle, seed: number, named: boolean): PropPart[] {
  const rnd = seededRandom(seed);
  const floorH = 3.1;
  const h = style.floors * floorH;
  const parts: PropPart[] = [{ s: 'box', x: 0, y: 0, z: 0, w, h, d, c: style.wall }];
  /** A band round the walls. Thin strips, because a full slab would lie across the storey above when drawn in 2D. */
  const band = (y: number, bh: number, out: number, c: string) => {
    for (const side of [1, -1]) parts.push({ s: 'box', x: 0, y, z: side * (d / 2 + out / 2), w: w + out * 2, h: bh, d: out, c });
    for (const side of [1, -1]) parts.push({ s: 'box', x: side * (w / 2 + out / 2), y, z: 0, w: out, h: bh, d, c });
  };
  band(0, 0.45, 0.06, shade(style.wall, -0.28));
  const face = (x: number, y: number, ww: number, hh: number, out: number, c: string, glow = false): PropPart => ({
    s: 'box',
    x,
    y,
    z: d / 2 + out / 2,
    w: ww,
    h: hh,
    d: out,
    c,
    ...(glow ? { glow } : {}),
  });
  const glass = () => (rnd() > 0.45 ? '#ffd98f' : '#8fb6cc');
  const bays = Math.max(2, Math.floor(w / 2.7));
  const bay = (i: number) => -w / 2 + (i + 0.5) * (w / bays);
  const doorX = 0;
  for (let f = 0; f < style.floors; f++) {
    const y = f * floorH + 1;
    for (let i = 0; i < bays; i++) {
      const x = bay(i);
      if (f === 0 && (style.shopfront || Math.abs(x - doorX) < 1.5)) continue;
      const lit = glass();
      parts.push(face(x, y - 0.08, 1.34, 1.62, 0.07, style.trim), face(x, y, 1.14, 1.42, 0.09, lit, lit === '#ffd98f'));
      parts.push(face(x, y, 0.05, 1.42, 0.11, style.trim), face(x, y - 0.16, 1.5, 0.09, 0.2, shade(style.trim, -0.1)));
    }
    if (f > 0) band(f * floorH - 0.08, 0.14, 0.04, shade(style.wall, 0.16));
    // Side and rear windows, so buildings still look finished when the camera turns.
    for (const side of [-1, 1])
      for (let i = 0; i < Math.max(1, Math.floor(d / 3.6)); i++) {
        const lit = glass();
        parts.push({
          s: 'box',
          x: side * (w / 2 + 0.02),
          y,
          z: -d / 2 + (i + 0.5) * (d / Math.max(1, Math.floor(d / 3.6))),
          w: 0.06,
          h: 1.4,
          d: 1.1,
          c: lit,
          ...(lit === '#ffd98f' ? { glow: true } : {}),
        });
      }
    for (let i = 0; i < bays; i += 2) {
      const lit = glass();
      parts.push({ s: 'box', x: bay(i), y, z: -d / 2 - 0.02, w: 1.1, h: 1.4, d: 0.06, c: lit, ...(lit === '#ffd98f' ? { glow: true } : {}) });
    }
  }
  if (style.shopfront) {
    for (const side of [-1, 1]) {
      const sw = w / 2 - 1.2;
      parts.push(
        face(side * (0.85 + sw / 2), 0.5, sw, 1.95, 0.08, style.trim),
        face(side * (0.85 + sw / 2), 0.62, sw - 0.24, 1.7, 0.11, '#ffe2a6', true),
      );
      parts.push(face(side * (0.85 + sw / 2), 0.62, 0.07, 1.7, 0.13, style.trim));
    }
  }
  if (style.awning) {
    const n = Math.max(4, Math.round(w / 0.9));
    for (let i = 0; i < n; i++)
      parts.push({
        s: 'box',
        x: -w / 2 + (i + 0.5) * (w / n),
        y: 2.55,
        z: d / 2 + 0.55,
        w: w / n,
        h: 0.14,
        d: 1.1,
        c: i % 2 ? '#fbf3e2' : style.awning,
      });
  }
  // Front door and step
  parts.push(face(doorX, 0, 1.34, 2.36, 0.09, style.trim), face(doorX, 0.05, 1.08, 2.16, 0.13, named ? '#8a4b34' : shade(style.wall, -0.45)));
  parts.push(face(doorX, 1.2, 0.72, 0.8, 0.15, '#ffe2a6', true));
  parts.push({ s: 'box', x: doorX, y: 0, z: d / 2 + 0.45, w: 1.8, h: 0.08, d: 0.9, c: '#b9b2a6' });
  if (named) parts.push(asBoard(face(0, 2.78, Math.min(w - 0.6, 6), 0.62, 0.16, shade(style.trim, -0.62))));
  if (style.pitched) {
    parts.push({ s: 'gable', x: 0, y: h, z: 0, w: w + 0.7, h: Math.min(2.8, d * 0.32), d: d + 0.9, c: style.roof });
    parts.push({ s: 'box', x: w * 0.3, y: h + 0.5, z: -d * 0.14, w: 0.7, h: 2.5, d: 0.7, c: shade(style.wall, -0.3) });
  } else {
    parts.push(
      { s: 'box', x: 0, y: h, z: 0, w: w + 0.3, h: 0.35, d: d + 0.3, c: style.trim },
      { s: 'box', x: 0, y: h + 0.35, z: 0, w: w - 0.1, h: 0.05, d: d - 0.1, c: style.roof },
    );
    parts.push({ s: 'box', x: -w * 0.24, y: h + 0.4, z: -d * 0.16, w: 1.5, h: 0.9, d: 1.2, c: '#9aa5ad' });
  }
  return parts;
}

/** Places you walk into rather than through a door. */
const OPEN_AIR = new Set(['park', 'quay', 'yard', 'farm', 'pasture', 'market-square', 'camp', 'range']);

/** Torches and clutter along the streets of an old town, and gardens, trees and long grass behind the houses. */
/** Where a town has only so many street lamps, they stand by its square and its doors. Those are the ones it does not have. */
function sparedLamps(
  objects: readonly OutdoorObject[],
  doors: readonly OutdoorDoor[],
  squares: readonly (readonly [number, number])[],
  most: number,
): Set<OutdoorObject> {
  const spots = [...squares, ...doors.filter((d) => !d.openAir).map((d) => [d.x, d.z] as const)];
  const far = (o: OutdoorObject) =>
    Math.min(Infinity, ...squares.map(([x, z]) => Math.hypot(o.x - x, o.z - z) * 0.5), ...spots.map(([x, z]) => Math.hypot(o.x - x, o.z - z)));
  const all = objects.filter((o) => o.kind === 'street-lamp').map((o) => ({ o, far: far(o) }));
  return new Set(all.sort((a, b) => a.far - b.far).slice(most).map((q) => q.o)); // prettier-ignore
}
function dressOldStreets(
  chunk: WorldMapChunk,
  runs: ReturnType<typeof roadsOf>['runs'],
  water: OutdoorChunk['water'],
  doors: readonly OutdoorDoor[],
  at: (x: number, y: number) => [number, number],
  put: (kind: PropKind, x: number, z: number, w: number, d: number, o?: { turns?: number; solid?: boolean }) => void,
  free: (x: number, z: number) => boolean,
  rnd: () => number,
): void {
  const paved = chunk.landmarks
    .filter((l) => (l.kind === 'paving' && l.what !== 'earth') || l.kind === 'field')
    .map((l) => ({ c: at(l.x, l.y), w: (l.w ?? 0) * METRES_PER_UNIT, d: (l.h ?? 0) * METRES_PER_UNIT }));
  const open = chunk.plots.filter((p) => OPEN_AIR.has(p.kind)).map((p) => ({ c: at(p.x, p.y), w: p.w * METRES_PER_UNIT, d: p.h * METRES_PER_UNIT }));
  const kept = (x: number, z: number, m: number) =>
    [...paved, ...open].some((q) => Math.abs(q.c[0] - x) < q.w / 2 + m && Math.abs(q.c[1] - z) < q.d / 2 + m) || inWater(water, x, z, 1);
  const inRoad = (x: number, z: number, m: number) =>
    runs.some((r) => {
      const [along, across] = r.axis === 'x' ? [x, z] : [z, x];
      return along > r.from - m && along < r.to + m && Math.abs(across - r.line) < roadWidth(r.kind) / 2 + m;
    });
  /** Where another road is driven on. */
  const inWay = (own: (typeof runs)[number], x: number, z: number) =>
    runs.some((r) => {
      const [along, across] = r.axis === 'x' ? [x, z] : [z, x];
      return r !== own && along > r.from - 1 && along < r.to + 1 && Math.abs(across - r.line) < carriageWidth(r.kind) / 2 + 0.6;
    });
  for (const r of runs) {
    const street = r.kind.id === 'high-street' || r.kind.id === 'cobbled';
    if (!street && r.kind.id !== 'dirt-road') continue;
    const side = roadWidth(r.kind) / 2 - (street ? 0.4 : -0.5);
    for (const span of r.spans) {
      const n = Math.floor((span.to - span.from - 6) / (street ? 13 : 24));
      for (let i = 0; i <= n; i++) {
        const { x, z } = onRoad(r, (span.from + span.to) / 2 + (i - n / 2) * (street ? 13 : 24), (i % 2 ? 1 : -1) * side);
        if (free(x, z) && !kept(x, z, 0)) put('street-lamp', x, z, 0.3, 0.3);
        if (!street || rnd() < 0.5) continue;
        const q = onRoad(r, (span.from + span.to) / 2 + (i - n / 2) * 13 + 4 + rnd() * 4, (i % 2 ? -1 : 1) * (side - 0.1));
        if (!free(q.x, q.z) || kept(q.x, q.z, 0)) continue;
        const pick = rnd();
        // Not round the corner in a side street, where the carts go.
        if (inWay(r, q.x, q.z)) continue;
        if (pick < 0.4) put('bin', q.x, q.z, 0.6, 0.6);
        else if (pick < 0.7) put('sacks', q.x, q.z, 0.9, 0.6);
        else put('crates', q.x, q.z, 1, 0.6);
      }
    }
  }
  const wall = chunk.landmarks.some((l) => l.what === 'earth');
  /** Room to walk up to a door, and to see it. */
  const byDoor = (x: number, z: number) => doors.some((q) => !q.openAir && Math.abs(q.x - x) < 3 && Math.abs(q.z - z) < 7);
  for (let i = 0; i < 1100; i++) {
    const [x, z] = at(6 + rnd() * 500, 6 + rnd() * 500);
    if (!free(x, z) || kept(x, z, 0.6) || inRoad(x, z, 1) || byDoor(x, z)) continue;
    const [gx, gz] = [Math.abs(x - at(256, 0)[0]) / METRES_PER_UNIT, Math.abs(z - at(0, 256)[1]) / METRES_PER_UNIT];
    const inside = wall && gx < 214 && gz < 214;
    const k = rnd();
    if (inside) {
      if (k < 0.12) put(biomeTreeKind(chunk.kit === 'primitive' ? 'primitive' : 'medieval', chunk.seed + i, 'street'), x, z, 0.7, 0.7);
      else if (k < 0.2) put('bush', x, z, 1.2, 0.8, { solid: false });
      else if (k < 0.26) put('wood-pile', x, z, 1.8, 0.6);
      else if (k < 0.3) put('barrels', x, z, 1.1, 0.7);
      else if (k < 0.5) put('grass', x, z, 0.9, 0.5, { solid: false });
    } else if (k < 0.2) put(biomeTreeKind(chunk.kit === 'primitive' ? 'primitive' : 'medieval', chunk.seed + i, 'wild'), x, z, 0.7, 0.7);
    else if (k < 0.3) put('bush', x, z, 1.2, 0.8, { solid: false });
    else if (k < 0.55) put('flowers', x, z, 0.8, 0.7, { solid: false });
    else if (k < 0.95) put('grass', x, z, 0.9, 0.5, { solid: false });
    else put('rock', x, z, 0.6, 0.6);
  }
}

type Put = (kind: PropKind, x: number, z: number, w: number, d: number, o?: { turns?: number; solid?: boolean; accent?: string }) => void;

/** Open ground in a town after the end: a square gone wild, a watch yard, an allotment, an army post nobody came back to. */
function layRuinedGround(
  pl: { placeId: string; kind: string; name: string; front: 'south' | 'north' },
  { x, z, w, d, sign }: { x: number; z: number; w: number; d: number; sign: number },
  {
    ground,
    put,
    raise,
    rnd,
    key,
    garden,
  }: {
    ground: PropPart[];
    put: Put;
    raise: (id: string, x: number, z: number, w: number, d: number, style: FacadeStyle, front: 'south' | 'north') => void;
    rnd: () => number;
    key: string;
    garden: (at: { x: number; z: number }) => void;
  },
): void {
  const fence = (n: number, gap = 0) => {
    for (let i = 0; i < n; i++) if (rnd() >= gap) put('fence', x + ((i + 0.5) / n - 0.5) * w, z - sign * (d / 2 - 0.2), w / n, 0.14);
  };
  if (pl.kind === 'park') {
    ground.push(slab(x, z, w, d, 0.004, '#84a061'), slab(x, z, 2, d, 0.012, '#b3ab95'), slab(x, z, w, 1.8, 0.013, '#b3ab95'));
    put('well', x, z, 2.2, 2.2);
    for (const [fx, fz] of [[-0.4, -0.36], [0.4, -0.38], [-0.42, 0.34], [0.38, 0.36], [0.2, -0.4]] as const) put(rnd() < 0.3 ? 'dead-tree' : 'oak', x + w * fx, z + d * fz, 0.8, 0.8); // prettier-ignore
    for (const side of [-1, 1]) put('bench', x + side * 4, z - 2, 1.7, 0.55);
    put('rubble', x + w * 0.2, z + d * 0.2, 2.4, 1.8);
    for (let i = 0; i < 26; i++)
      put(i % 3 ? 'grass' : 'flowers', x + (rnd() - 0.5) * w * 0.94, z + (rnd() - 0.5) * d * 0.9, 0.9, 0.6, { solid: false });
  } else if (pl.kind === 'farm') {
    ground.push(slab(x, z, w, d, 0.004, '#a3966c'), slab(x + w * 0.16, z + sign * -d * 0.1, w * 0.56, d * 0.52, 0.012, '#7d6040'));
    garden({ x: x + w * 0.16, z: z - sign * d * 0.1 });
    raise(
      `${key}:shed:${pl.placeId}`,
      x - w * 0.34,
      z - sign * d * 0.18,
      8,
      6,
      { wall: '#a98d68', roof: '#6d6458', trim: '#cdbf9f', floors: 1, pitched: true },
      pl.front,
    );
    put('water-tank', x - w * 0.12, z - sign * d * 0.34, 2, 2);
    put('scarecrow', x + w * 0.4, z - sign * d * 0.32, 0.7, 0.4);
    for (const f of [0.06, 0.2, 0.34]) put('planter', x + w * f, z + sign * d * 0.32, 2.6, 1.2);
    fence(12);
  } else if (pl.kind === 'camp') {
    ground.push(slab(x, z, w * 0.8, d * 0.76, 0.012, '#9a9076'));
    for (const f of [-0.28, 0.02]) put('tent', x + w * f, z - sign * d * 0.24, 3, 2.6, { turns: sign > 0 ? 0 : 2 });
    put('fire-barrel', x - w * 0.12, z + sign * d * 0.12, 0.7, 0.7);
    put('container', x + w * 0.3, z - sign * d * 0.2, 6, 2.4);
    for (const f of [-0.34, -0.1, 0.3]) put('sandbags', x + w * f, z + sign * d * 0.4, 2.6, 0.7);
    put('dead-car', x + w * 0.22, z + sign * d * 0.18, 1.9, 4.2, { turns: 1, accent: '#66714f' });
  } else {
    // A yard: beaten ground, a fire, and somewhere to sit out a watch.
    ground.push(slab(x, z, w, d, 0.012, '#aba084'));
    put('fire-barrel', x, z - sign * d * 0.06, 0.7, 0.7);
    for (const s of [-1, 1]) put('bench', x + s * w * 0.18, z - sign * d * 0.06, 1.7, 0.55, { turns: 1 });
    put('straw-man', x - w * 0.36, z - sign * d * 0.32, 0.7, 0.4);
    put('straw-man', x - w * 0.2, z - sign * d * 0.32, 0.7, 0.4);
    put('sandbags', x + w * 0.3, z - sign * d * 0.36, 2.6, 0.7);
    put('crates', x + w * 0.38, z + sign * d * 0.2, 1.4, 0.9);
  }
}

/** Lanterns and tubs in the street people live in; wrecks, rubble and weeds in all the others. */
function dressRuinedStreets(
  chunk: WorldMapChunk,
  runs: ReturnType<typeof roadsOf>['runs'],
  doors: readonly OutdoorDoor[],
  at: (x: number, y: number) => [number, number],
  put: Put,
  free: (x: number, z: number) => boolean,
  rnd: () => number,
  tendedAt: (x: number, y: number) => boolean,
  ground: PropPart[],
): void {
  const [ox, oz] = at(0, 0);
  const lived = (x: number, z: number) => tendedAt((x - ox) / METRES_PER_UNIT, (z - oz) / METRES_PER_UNIT);
  const open = chunk.plots.filter((p) => OPEN_AIR.has(p.kind)).map((p) => ({ c: at(p.x, p.y), w: p.w * METRES_PER_UNIT, d: p.h * METRES_PER_UNIT }));
  const kept = (x: number, z: number, m: number) => open.some((q) => Math.abs(q.c[0] - x) < q.w / 2 + m && Math.abs(q.c[1] - z) < q.d / 2 + m);
  const byDoor = (x: number, z: number) => doors.some((q) => !q.openAir && Math.abs(q.x - x) < 2.6 && Math.abs(q.z - z) < 6);
  /** A crack: a few short lengths, each setting off from where the last one stopped. */
  const crack = (x: number, z: number, lengths: number, along: boolean) => {
    let [px, pz] = [x, z];
    let turn = (along ? 0 : Math.PI / 2) + rnd() * 0.6 - 0.3;
    for (let i = 0; i < lengths; i++) {
      const long = 0.5 + rnd() * 0.9;
      const [nx, nz] = [px + Math.cos(turn) * long, pz + Math.sin(turn) * long];
      const [sx, sz] = [-Math.sin(turn) * 0.045, Math.cos(turn) * 0.045];
      ground.push({ s: 'poly', x: 0, y: 0.0335, z: 0, w: 0, h: 0, d: 0, c: '#5b5c5f', pts: [[px - sx, pz - sz], [nx - sx, nz - sz], [nx + sx, nz + sz], [px + sx, pz + sz]] }); // prettier-ignore
      [px, pz, turn] = [nx, nz, turn + rnd() * 1.5 - 0.75];
    }
  };
  for (const r of runs)
    for (const span of r.spans) {
      const side = carriageWidth(r.kind) / 2 + (r.kind.city ? 0.5 : 0.9);
      const mid = (span.from + span.to) / 2;
      const n = Math.floor((span.to - span.from - 6) / 9);
      for (let i = 0; i <= n; i++)
        for (const s of [-1, 1]) {
          const { x, z } = onRoad(r, mid + (i - n / 2) * 9, s * side);
          if (!free(x, z)) continue;
          const pick = (i + (s > 0 ? 1 : 0)) % 2;
          if (lived(x, z)) {
            if (pick) put('street-lamp', x, z, 0.3, 0.3);
            else if (!byDoor(x, z)) put(rnd() < 0.6 ? 'planter' : 'crates', x, z, r.axis === 'x' ? 1.8 : 0.8, r.axis === 'x' ? 0.8 : 1.8);
          } else if (r.kind.city) {
            if (pick) put('dead-lamp', x, z, 0.3, 0.3);
            else if (rnd() < 0.34) put('bin', x, z, 0.5, 0.5);
            else if (rnd() < 0.3 && !byDoor(x, z)) put('tree', x, z, 0.7, 0.7);
          }
        }
      // Whatever was on the road when it stopped. There is always a way round.
      const wide = carriageWidth(r.kind);
      for (let q = span.from + 8; q < span.to - 8; q += 7 + rnd() * 9) {
        const s = rnd() < 0.5 ? -1 : 1;
        const { x, z } = onRoad(r, q, s * wide * (0.2 + rnd() * 0.22));
        crack(x + (rnd() - 0.5) * 3, z + (rnd() - 0.5) * 3, 3 + Math.floor(rnd() * 4), rnd() < 0.5);
        if (lived(x, z) || !free(x, z) || byDoor(x, z)) continue;
        const k = rnd();
        if (k < 0.42)
          put('dead-car', x, z, 1.8, 4.1, {
            turns: (r.axis === 'x' ? 1 : 0) + (rnd() < 0.5 ? 2 : 0),
            accent: CAR_COLORS[Math.floor(rnd() * CAR_COLORS.length)]!,
          });
        else if (k < 0.52) put('rubble', x, z, 2, 1.6);
        else if (k < 0.75) put('litter', x, z, 2.4, 1.6, { solid: false });
        else put('weeds', x, z, 1.6, 1.2, { solid: false });
      }
      // Weeds along the kerbs and up through the middle.
      for (let q = span.from + 2; q < span.to - 2; q += 2.6) {
        const { x, z } = onRoad(r, q + rnd() * 2, (rnd() < 0.7 ? (rnd() < 0.5 ? -1 : 1) * (wide / 2 + rnd() * 0.3) : (rnd() - 0.5) * wide) as number);
        if (!lived(x, z) && free(x, z)) put('weeds', x, z, 1.3, 0.7, { solid: false });
      }
    }
  const inRoad = (x: number, z: number, m: number) =>
    runs.some((r) => {
      const [along, across] = r.axis === 'x' ? [x, z] : [z, x];
      return along > r.from - m && along < r.to + m && Math.abs(across - r.line) < roadWidth(r.kind) / 2 + m;
    });
  for (let i = 0; i < 800; i++) {
    const [x, z] = at(6 + rnd() * 500, 6 + rnd() * 500);
    if (!free(x, z) || kept(x, z, 0.8) || inRoad(x, z, 0.6) || byDoor(x, z)) continue;
    const k = rnd();
    if (lived(x, z)) {
      if (k < 0.05) put('crates', x, z, 1.4, 0.9);
      else if (k < 0.12) put('grass', x, z, 0.9, 0.5, { solid: false });
    } else if (k < 0.12) put(k < 0.03 ? 'dead-tree' : k < 0.08 ? 'birch' : 'tree', x, z, 0.7, 0.7);
    else if (k < 0.3) put('bush', x, z, 1.2, 0.8, { solid: false });
    else if (k < 0.36) put('rubble', x, z, 2, 1.6);
    else if (k < 0.75) put('grass', x, z, 0.9, 0.5, { solid: false });
    else if (k < 0.85) put('flowers', x, z, 0.8, 0.7, { solid: false });
  }
}

const habitatOf = (chunk: WorldMapChunk): Habitat =>
  chunk.curated
    ? 'town'
    : chunk.nature === 'moor' || chunk.nature === 'marsh'
      ? chunk.nature
      : chunk.nature === 'mountains' || chunk.nature === 'hills'
        ? 'hill'
        : 'meadow';

/** Something wild as it stands there, with all of it, some or nothing left to pick. */
const grownAs = (o: OutdoorObject, left: Left): PropPart[] => {
  const seed = hashed(o.id) % 100000;
  return o.plant!.bush ? fruited(o.bare!, o.plant!.look, seed, left) : plantPatch(o.plant!.look, 0.8, 0.7, seed, left);
};

/** Turn one map chunk into streets, buildings and planting. */
export function buildOutdoorChunk(
  chunk: WorldMapChunk,
  patch: LandPatch | null = null,
  lines: {
    map: PowerMap;
    overhead: boolean;
    masts: boolean;
    era?: 'none' | 'telegraph' | 'cable';
    height: (x: number, z: number) => number;
  } | null = null,
  /** The most street lamps there are, where the town has only so many. */
  lamps?: number,
  /** What stands about of the water, and the net under this district's streets. */
  pipes: { map: WaterMap; net: WaterDef | null; height: (x: number, z: number) => number } | null = null,
  /** What stands about of piped gas, and the net under this district's streets. */
  gas: { map: GasMap; net: GasDef | null; era: GasEra; height: (x: number, z: number) => number } | null = null,
  /** World techAge (e.g. 'electric', 'digital') used to pick matching era railways. */
  techAge?: string,
  /** Optional lookup providing real `roomsOfPlace` definitions so modular buildings match game rooms. */
  roomsForPlace?: (placeId: string) => { id: string; name: string; kind: string; storey?: number; purposeTags?: string[] }[] | undefined,
  /** Optional lookup returning non-standard founding scale tradition metrics for buildings in this chunk. */
  scaleFor?: (
    placeId?: string,
  ) => { id: string; architecture: ArchitectureMetrics; acceptedFits?: readonly FurnitureFitTag[]; inclusive?: boolean } | undefined,
): OutdoorChunk {
  const scaleFields = (placeId?: string) => {
    const s = scaleFor?.(placeId);
    return s
      ? {
          scaleTraditionId: s.id,
          architecture: s.architecture,
          ...(s.acceptedFits?.length ? { acceptedFits: s.acceptedFits } : {}),
          ...(s.inclusive ? { inclusive: true } : {}),
        }
      : {};
  };
  const U = METRES_PER_UNIT;
  const ox = chunk.cx * CHUNK_METRES;
  const oz = chunk.cy * CHUNK_METRES;
  const at = (x: number, y: number): [number, number] => [ox + x * U, oz + y * U];
  const rnd = seededRandom(chunk.seed);
  const ground: PropPart[] = [];
  const objects: OutdoorObject[] = [];
  const doors: OutdoorDoor[] = [];
  const chimneys: { x: number; y: number; z: number; placeId?: string }[] = [];
  const modularSolids: WorldAABB[] = [];
  /** Paving that lies over the roads running into it. */
  const allWater = chunk.kind === 'water';

  // Layers lie about a centimetre apart, or they would flicker through each other in 3D.
  const [mx, mz] = at(256, 256);
  const old = chunk.kit === 'medieval';
  const primitive = chunk.kit === 'primitive';
  const industrial = chunk.kit === 'industrial';
  const steampunk = chunk.kit === 'steampunk';
  const solarpunk = chunk.kit === 'solarpunk';
  const arcaneKit = chunk.kit === 'arcane';
  const station = chunk.kit === 'station';
  const later = chunk.kit === 'sci-fi' || station;
  const alien = chunk.kit === 'otherworld';
  const lunar = chunk.kit === 'lunar';
  const martian = chunk.kit === 'martian';
  const fey = chunk.kit === 'fey';
  const barren = lunar || martian;
  const offworld = alien || station || barren || fey;
  const surfaceLandmarks: NonNullable<OutdoorChunk['surfaceLandmarks']> = [];
  const isruStations: NonNullable<OutdoorChunk['isruStations']> = [];
  /** Where people from elsewhere came down and built the way they do at home. */
  const outpost = alien && chunk.landmarks.some((l) => l.what === 'pad');
  const deck = chunk.deck?.map((r) => ({ x: ox + r.x * U, z: oz + r.y * U, w: r.w * U, d: r.h * U })) ?? null;
  const ruined = chunk.kit === 'ruined';
  /** Whether anybody still looks after this spot, in map units. */
  const tendedAt = (x: number, y: number) =>
    !!chunk.tended && Math.abs(x - chunk.tended.x) < chunk.tended.w / 2 && Math.abs(y - chunk.tended.y) < chunk.tended.h / 2;
  if (deck && !deck.length) strewRocks(chunk, ox, oz, objects);
  else if (deck) layDeck(deck, ground, objects, chunk.key);
  else
    ground.push(
      slab(
        mx,
        mz,
        CHUNK_METRES,
        CHUNK_METRES,
        -0.03,
        allWater
          ? WATER
          : lunar
            ? (chunk.land?.grass ?? '#8b909a')
            : martian
              ? (chunk.land?.grass ?? '#a95b3c')
              : fey
                ? (chunk.land?.grass ?? '#355c58')
                : chunk.curated && !old && !primitive && !chunk.field
                  ? later
                    ? DECK
                    : ruined
                      ? '#8fa06f'
                      : industrial || steampunk
                        ? '#736c63'
                        : solarpunk
                          ? '#6fa656'
                          : arcaneKit
                            ? '#bdb7a8'
                            : GRASS_CITY
                  : primitive
                    ? '#6f8a4b'
                    : GRASS,
      ),
    );

  const put = (
    kind: PropKind,
    x: number,
    z: number,
    w: number,
    d: number,
    o: { turns?: number; solid?: boolean; accent?: string; label?: string; stand?: { x: number; z: number } } = {},
  ) => {
    const parts = turnParts(
      buildProp(
        kind,
        w,
        d,
        {
          ...DEFAULT_PROP_COLORS,
          ...(o.accent ? { accent: o.accent } : {}),
          ...(later ? { wood: '#cbd5dd', woodDark: '#57667a' } : {}),
          ...(chunk.kit ? { kit: chunk.kit } : {}),
          ...(chunk.land ? { land: chunk.land } : {}),
        },
        chunk.seed + objects.length * 97,
      ),
      o.turns ?? 0,
    );
    const swap = (o.turns ?? 0) % 2 !== 0;
    objects.push({
      id: `${chunk.key}:${kind}:${objects.length}`,
      kind,
      x,
      y: 0,
      z,
      w: swap ? d : w,
      d: swap ? w : d,
      h: parts.reduce((m, p) => Math.max(m, p.y + p.h), 0),
      parts,
      solid: o.solid ?? true,
      ...(o.label ? { label: o.label } : {}),
      ...(o.stand ? { stand: o.stand } : {}),
    });
  };

  // City blocks are paved up to the pavements; the middle of a block stays green.
  const water: OutdoorChunk['water'] = { river: null, sea: null, lakes: [], all: allWater };
  const bridges: OutdoorChunk['bridges'] = [];
  const piers: OutdoorChunk['piers'] = [];
  const moorings: OutdoorChunk['moorings'] = [];
  const sunken: OutdoorChunk['sunken'] = [];
  const fields: OutdoorField[] = [];
  const pier = (x: number, z: number, w: number, d: number) => {
    // Each a hair above the last, where two decks meet.
    const y = 0.055 + piers.length * 0.012;
    piers.push({ x, z, w, d });
    ground.push(slab(x, z, w, d, y, PLANKS));
    // Boards, with a gap of shadow between them.
    const [long, n] = [Math.max(w, d), Math.floor(Math.max(w, d) / 0.55)];
    for (let i = 1; i < n; i++) {
      const at = (i / n - 0.5) * long;
      ground.push(w > d ? slab(x + at, z, 0.05, d, y + 0.004, SEAM) : slab(x, z + at, w, 0.05, y + 0.004, SEAM));
    }
  };
  const paths: { pts: [number, number][]; half: number }[] = [];
  const poly = (y: number, c: string, pts: [number, number][]) => ground.push({ s: 'poly', x: 0, y, z: 0, w: 0, h: 0, d: 0, c, pts });
  const peaks = patch?.peaks ?? [];
  if (!chunk.curated && !allWater) ground.push(...mountainGround(peaks, ox, oz, CHUNK_METRES));
  /** How far the ground falls away under something, so its foot can reach down to it. */
  const drop = (x: number, z: number, w: number, d: number) =>
    patch ? Math.max(0, ...[-1, 1].flatMap((a) => [-1, 1].map((b) => patch.at(x, z) - patch.at(x + (a * w) / 2, z + (b * d) / 2)))) + 0.05 : 0;
  const stand = (kind: 'crag' | 'cave' | 'old-stone', x: number, z: number, w: number, d: number, parts: PropPart[], solid = true) =>
    objects.push({ id: `${chunk.key}:${kind}:${objects.length}`, kind, x, y: 0, z, w, d, h: Math.max(...parts.map((p) => p.y + p.h)), parts, solid });
  // Drifts in the snow and slabs showing through the scree.
  for (let i = 0; peaks.length && chunk.nature === 'mountains' && i < 90; i++) {
    const [px, pz, r] = [ox + 6 + rnd() * (CHUNK_METRES - 12), oz + 6 + rnd() * (CHUNK_METRES - 12), 1.6 + rnd() * 4];
    const up = upMountain(peaks, px, pz);
    if (up > 0.6) continue;
    const turn = rnd() * 6;
    const tints = ['#dde7ee', '#f7fafc', '#98978f', '#b1b0a8', '#99997d', '#8f9c6c'];
    const k = (up < 0.19 ? 0 : up < 0.36 ? 2 : 4) + (i % 2);
    if (up >= 0.19 && up < 0.25) continue;
    poly(
      -0.0092 + k * 0.0005,
      tints[k]!,
      Array.from({ length: 11 }, (_, e): [number, number] => {
        const a = (e / 11) * Math.PI * 2;
        const q = r * (0.85 + 0.14 * Math.sin(a * 2 + turn));
        return [px + Math.cos(a) * q, pz + Math.sin(a) * q * 0.55];
      }),
    );
  }
  // Meadows are a patchwork: longer grass here, drier there. Moor and marsh have colours of their own.
  const patches = { moor: ['#9a8494', '#8b9268', '#a48c92'], marsh: ['#6f8f5e', '#7b8b57', '#5f8562'], mountains: [] }[chunk.nature as string] ?? [
    '#92b777',
    '#7ea868',
    '#9dbb74',
  ];
  if (!chunk.curated && !allWater && patches.length && !offworld)
    for (let i = 0; i < (chunk.nature === 'moor' ? 24 : 13); i++) {
      const r = 7 + rnd() * 11;
      const span = CHUNK_METRES - 2 * r;
      const [px, pz] = [ox + r + rnd() * span, oz + r + rnd() * span];
      const turn = rnd() * 6;
      const rim = Array.from({ length: 14 }, (_, k): [number, number] => {
        const a = (k / 14) * Math.PI * 2;
        const q = r * (0.86 + 0.13 * Math.sin(a * 2 + turn));
        return [px + Math.cos(a) * q, pz + Math.sin(a) * q * 0.7];
      });
      poly(-0.0095 + i * 0.0004, patches[i % 3]!, rim);
    }

  for (const lm of chunk.landmarks) {
    const [x, z] = at(lm.x, lm.y);
    if (lm.kind === 'water-body' && lm.path) {
      const pts = samplePath(lm.path).map(([a, b]) => at(a, b));
      if (chunk.biome === 'river-city') {
        water.river = pts;
        const bank = (k: number): [number, number][] => [
          ...pts.map(([a, b]): [number, number] => [a, b - k]),
          ...[...pts].reverse().map(([a, b]): [number, number] => [a, b + k]),
        ];
        ground.push({ s: 'poly', x: 0, y: -0.008, z: 0, w: 0, h: 0, d: 0, c: '#c9bf9d', pts: bank(RIVER_HALF_WIDTH + 1.4) });
        ground.push({ s: 'poly', x: 0, y: -0.004, z: 0, w: 0, h: 0, d: 0, c: WATER, pts: bank(RIVER_HALF_WIDTH) });
      } else {
        const shore = pts.filter(([, b]) => b < oz + 440 * U);
        water.sea = shore;
        const sea = (k: number): [number, number][] => [
          ...shore.map(([a, b]): [number, number] => [a, b - k]),
          // A little into the next tiles, so that the land below shows nowhere between them.
          [ox + CHUNK_METRES + 1, oz + CHUNK_METRES + 1],
          [ox - 1, oz + CHUNK_METRES + 1],
        ];
        ground.push({ s: 'poly', x: 0, y: -0.008, z: 0, w: 0, h: 0, d: 0, c: '#e3d3a4', pts: sea(2.6) });
        ground.push({ s: 'poly', x: 0, y: -0.004, z: 0, w: 0, h: 0, d: 0, c: WATER, pts: sea(0) });
      }
    } else if (lm.kind === 'lake' && lm.path) {
      const pts = samplePath(lm.path, 4).map(([a, b]) => at(a, b));
      const grown = (m: number) =>
        pts.map(([a, b]): [number, number] => {
          const r = Math.hypot(a - x, b - z) || 1;
          return [a + ((a - x) / r) * m, b + ((b - z) / r) * m];
        });
      poly(0.014, '#cdbf92', grown(1.5));
      poly(0.022, WATER, pts);
      poly(0.03, LAKE_LIGHT, grown(-(lm.r ?? 60) * U * 0.22));
      water.lakes.push(pts);
      for (const [i, [a, b]] of grown(0.4).entries()) {
        if (i % 4 === 0 && rnd() > 0.35) put('reeds', a, b, 1.4, 0.6, { solid: false });
        else if (i % 11 === 5) put('rock', a, b, 0.7 + rnd() * 0.6, 0.7);
      }
    } else if (lm.kind === 'path' && lm.path) {
      const pts = samplePath(lm.path, 16).map(([a, b]) => at(a, b));
      const kind = roadKind(lm.road ?? 'trail');
      const half = roadWidth(kind) / 2;
      paths.push({ pts, half });
      // Mitred where pieces meet, so it bends without gaps.
      const right = pts.map((_, i): [number, number] => {
        const [a, b] = [pts[Math.max(0, i - 1)]!, pts[Math.min(pts.length - 1, i + 1)]!];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      });
      const edge = (i: number, k: number): [number, number] => [pts[i]![0] + right[i]![0] * k, pts[i]![1] + right[i]![1] * k];
      const ribbon = (y: number, c: string, from: number, to: number) => {
        for (let i = 1; i < pts.length; i++) poly(y, c, [edge(i - 1, to), edge(i, to), edge(i, from), edge(i - 1, from)]);
      };
      const bands = drivenBands(kind);
      if (bands.length > 1) ribbon(0.02, kind.side, -half, half);
      for (const [from, to] of bands) ribbon(bands.length > 1 ? 0.03 : 0.02, kind.surface, from, to);
    } else if (lm.kind === 'forest') {
      const [rx, rz] = [((lm.w ?? 200) * U) / 2, ((lm.h ?? 200) * U) / 2];
      // A wood that runs up to the next tile ends in a ragged edge short of it, not in a straight line.
      const rim = (k: number) =>
        Array.from({ length: 48 }, (_, i): [number, number] => {
          const a = (i / 48) * Math.PI * 2;
          const [px, pz] = [x + Math.cos(a) * rx * k, z + Math.sin(a) * rz * k];
          const short = 1 + speck(chunk.seed + i, 3) * 3 + (1 - k) * 22;
          return [Math.max(ox + short, Math.min(ox + CHUNK_METRES - short, px)), Math.max(oz + short, Math.min(oz + CHUNK_METRES - short, pz))];
        });
      poly(0, '#7aa262', rim(1));
      poly(0.008, '#6e955a', rim(0.82));
      // Pines, oaks or birches lead in each wood, with a few of the others.
      const kinds = (['pine', 'oak', 'birch'] as const).map((_, i, all) => all[(i + (chunk.seed % 3)) % 3]!);
      const GAP = 7;
      for (let gz = -rz; gz < rz; gz += GAP)
        for (let gx = -rx; gx < rx; gx += GAP) {
          const [tx, tz] = [x + gx + rnd() * GAP * 0.8, z + gz + rnd() * GAP * 0.8];
          const q = Math.hypot((tx - x) / rx, (tz - z) / rz);
          const pick = rnd();
          if (q > 1 || pick < q * q * 0.6) continue;
          const small = rnd();
          if (small < 0.68) put(kinds[pick > 0.9 ? 2 : pick > 0.72 ? 1 : 0]!, tx, tz, 0.7, 0.7);
          else if (small < 0.84) put('fern', tx, tz, 0.8, 0.8, { solid: false });
          else if (small < 0.9) put('bush', tx, tz, 1.2, 0.8, { solid: false });
          else if (small < 0.94) put('rock', tx, tz, 0.6 + rnd() * 0.9, 0.7);
          else if (small < 0.97) put('log', tx, tz, 1.8, 0.4, { turns: small > 0.955 ? 1 : 0 });
          else put('stump', tx, tz, 0.6, 0.6);
        }
    } else if (lm.kind === 'crag') {
      const [w, d, h] = [(lm.w ?? 24) * U, (lm.h ?? 18) * U, lm.rise ?? 4];
      const snowy = upMountain(peaks, x, z) < 0.24;
      stand('crag', x, z, w, d, buildCrag(w, d, h, rnd, snowy, drop(x, z, w, d)));
      // Broken stone at its foot.
      for (let i = 0; i < 3; i++) put('rock', x + (rnd() - 0.5) * w * 1.3, z + d * 0.55 + rnd() * 1.6, 0.5 + rnd() * 0.9, 0.7);
    } else if (lm.kind === 'cave') {
      stand('cave', x, z, CAVE.w, CAVE.d, buildCaveMouth(rnd, drop(x, z, CAVE.w, CAVE.d)));
      doors.push({ placeId: caveId(chunk.cx, chunk.cy), label: 'Cave', x, z: z + CAVE.d / 2 + 0.7, openAir: false, wild: true });
    } else if (lm.kind === 'stones') {
      const r = ((lm.w ?? 60) * U) / 2 - 1;
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.2;
        const [w, d] = [0.9 + rnd() * 0.5, 0.6 + rnd() * 0.2];
        // One or two have come down over the years.
        const fallen = i === chunk.seed % 9 || i === (chunk.seed >>> 4) % 9;
        stand(
          'old-stone',
          x + Math.cos(a) * r,
          z + Math.sin(a) * r * 0.85,
          fallen ? 2.2 : w,
          d,
          buildStandingStone(fallen ? 2.2 : w, d, fallen ? 0.45 : 1.9 + rnd() * 1.1, rnd),
        );
      }
      stand('old-stone', x, z, 2.4, 1.4, buildStandingStone(2.4, 1.4, 0.6, rnd));
    } else if (lm.kind === 'ruin') {
      const [w, d] = [(lm.w ?? 52) * U * 0.6, (lm.h ?? 40) * U * 0.62];
      poly(0.004, '#a59f8c', [
        [x - w / 2, z - d / 2],
        [x + w / 2, z - d / 2],
        [x + w / 2, z + d / 2],
        [x - w / 2, z + d / 2],
      ]);
      const wall = (cx: number, cz: number, long: number, along: 'x' | 'z') => {
        const [ww, wd] = along === 'x' ? [long, 0.6] : [0.6, long];
        stand('old-stone', cx, cz, ww, wd, turnParts(buildRuinWall(long, rnd, drop(cx, cz, ww, wd)), along === 'x' ? 0 : 1));
      };
      wall(x, z - d / 2, w, 'x');
      wall(x - w / 2, z, d - 0.7, 'z');
      wall(x + w / 2, z - d * 0.2, d * 0.5, 'z');
      wall(x - w * 0.32, z + d / 2, w * 0.36, 'x');
      for (let i = 0; i < 5; i++) put('rock', x + (rnd() - 0.4) * w, z + (rnd() - 0.4) * d, 0.5 + rnd() * 0.6, 0.6);
    } else if (lm.kind === 'field') {
      const [w, d] = [(lm.w ?? 120) * U, (lm.h ?? 80) * U];
      ground.push(slab(x, z, w + 1.6, d + 1.6, -0.012, '#9aa75c'), slab(x, z, w, d, -0.008, '#9c7a51'));
      fields.push({ id: `${chunk.key}:${lm.id}`, x, z, w, d });
    } else if (lm.kind === 'park') {
      const w = (lm.w ?? 90) * U;
      const d = (lm.h ?? 60) * U;
      ground.push(
        slab(x, z, w, d, 0.012, '#86b46e'),
        slab(x, z, 2, d, 0.022, '#d9c9a3'),
        slab(x, z - d * 0.05, w, 1.8, 0.022, '#d9c9a3'),
        slab(x, z - d * 0.05, 5.4, 5.4, 0.024, '#d9c9a3'),
      );
      for (const [fx, fz] of [
        [-0.4, -0.38],
        [-0.2, -0.4],
        [0.22, -0.4],
        [0.41, -0.34],
        [-0.42, 0.3],
        [0.42, 0.28],
        [-0.28, 0.36],
        [0.27, 0.38],
      ] as const)
        put('tree', x + w * fx, z + d * fz, 0.7, 0.7);
      for (const side of [-1, 1]) put('bench', x + side * 3.6, z - d * 0.05 - 1.5, 1.7, 0.55);
      for (const side of [-1, 1]) put('street-lamp', x + side * 1.6, z + d * 0.22, 0.3, 0.3);
      for (let i = 0; i < 7; i++) put('bush', x + (rnd() - 0.5) * w * 0.86, z - d * 0.46 + rnd() * 1.2, 1.2, 0.8, { solid: false });
      put('bin', x + 5.2, z - d * 0.05 - 1.5, 0.5, 0.5);
    } else if (lm.kind === 'pier') {
      const [w, d] = [(lm.w ?? 40) * U, (lm.h ?? 12) * U];
      pier(x, z, w, d);
      // Posts at the corners that stand in the water.
      for (const [px, pz] of [-1, 1].flatMap((i) => [-1, 1].map((j) => [x + (i * w) / 2, z + (j * d) / 2] as const)))
        if (inWater(water, px, pz, 0)) stand('old-stone', px, pz, 0.2, 0.2, [{ s: 'cyl', x: 0, y: 0, z: 0, w: 0.2, h: 0.75, d: 0.2, c: '#6b4a2f' }]);
    } else if (lm.kind === 'mooring') {
      moorings.push({ id: `${chunk.cx}:${chunk.cy}:${lm.id}`, x, z, yaw: ((lm.turns ?? 0) * Math.PI) / 2, what: lm.what ?? 'rowing-boat' });
    } else if (lm.kind === 'sunken') {
      sunken.push({ id: `${chunk.cx}:${chunk.cy}:${lm.id}`, x, z, what: lm.what as 'wreck' });
    } else if (lm.kind === 'ship') {
      objects.push({ id: `${chunk.key}:${lm.id}`, kind: 'boat', x, y: 0, z, w: 9, d: 3.4, h: 6, parts: turnParts(fishingBoat(), 1), solid: true });
    } else if (lm.kind === 'lighthouse') {
      const parts: PropPart[] = [
        ...[0, 1, 2, 3].map((i): PropPart => ({
          s: 'cyl',
          x: 0,
          y: i * 2.4,
          z: 0,
          w: 3.6 - i * 0.45,
          h: 2.4,
          d: 3.6 - i * 0.45,
          c: i % 2 ? '#f7f1e6' : '#c9553f',
          taper: (3.6 - (i + 1) * 0.45) / (3.6 - i * 0.45),
        })),
        { s: 'cyl', x: 0, y: 9.6, z: 0, w: 1.7, h: 1.2, d: 1.7, c: '#ffe7ae', glow: true },
        { s: 'cyl', x: 0, y: 10.8, z: 0, w: 2, h: 0.8, d: 2, c: '#8d4339', taper: 0.1 },
      ];
      objects.push({ id: `${chunk.key}:lighthouse`, kind: 'lighthouse', x, y: 0, z, w: 3.6, d: 3.6, h: 11.6, parts, solid: true });
    } else if (lm.kind === 'grove') {
      const r = (lm.r ?? 24) * U;
      for (let i = 0; i < 9; i++) {
        const a = rnd() * Math.PI * 2;
        const q = Math.sqrt(rnd()) * r * 2.2;
        put('tree', x + Math.cos(a) * q, z + Math.sin(a) * q, 0.7, 0.7);
      }
    } else if (lm.kind === 'paving') {
      const [w, d] = [(lm.w ?? 60) * U, (lm.h ?? 60) * U];
      if (lm.what === 'pad') layPad(ground, x, z, w, d);
      else if (lm.what === 'runway' || lm.what === 'apron' || lm.what === 'helipad')
        for (const [lx, lz] of layAirfieldPaving(ground, lm.what, x, z, w, d)) put('runway-light', lx, lz, 0.2, 0.2, { solid: false });
      else if (lm.what === 'earth') ground.push(slab(x, z, w, d, 0.0005, ruined ? '#a89f82' : '#a8a97f', 'earth'));
      else if (lm.what === 'car-park') {
        // Rows of bays with a lane between, and whoever came by car today.
        ground.push(slab(x, z, w, d, 0.004, '#6f7175', 'asphalt'));
        const [rows, cols] = [Math.max(1, Math.floor(d / 17)), Math.floor((w - 4) / 2.7)];
        for (let r = 0; r < rows; r++)
          for (const side of [-1, 1]) {
            const bz = z - d / 2 + ((r + 0.5) * d) / rows + side * 5.6;
            for (let i = 0; i <= cols; i++) {
              const bx = x + (i - cols / 2) * 2.7;
              ground.push({ ...slab(bx, bz, 0.12, 5, 0.012, '#dfe1dd') });
              if (i < cols && rnd() < 0.2)
                put('car', bx + 1.35, bz, 1.8, 4.1, { accent: ['#c65f5f', '#4f7ea8', '#e0c15c', '#7fa39a', '#d8dadc'][i % 5] });
            }
          }
        for (const k of [-0.5, 0.5]) put('street-lamp', x + w * k * 0.96, z, 0.3, 0.3);
      } else if (lm.what === 'tarmac') ground.push(slab(x, z, w, d, 0.004, '#7f8084', 'asphalt'));
      else if (lm.what === 'gravel') ground.push(slab(x, z, w, d, 0.004, '#bdb096', 'earth'));
      else {
        ground.push(slab(x, z, w, d, 0.0215, '#a39b8e', 'setts'));
        // See the note at the roads: what comes after has to stay where it was.
        for (let i = 0; i < 750; i++) rnd();
      }
    } else if (lm.kind === 'town-wall') {
      const [w, d] = [(lm.w ?? 4) * U, (lm.h ?? 4) * U];
      const build = ruined ? buildScrapWall : buildTownWall;
      stand('old-stone', x, z, w, d, turnParts(build(Math.max(w, d), Math.min(w, d), rnd, drop(x, z, w, d)), w >= d ? 0 : 1));
    } else if (lm.kind === 'tower') {
      const dia = (lm.r ?? 9) * 2 * U;
      stand('old-stone', x, z, dia, dia, ruined ? buildWatchtower(dia, drop(x, z, dia, dia)) : buildTower(dia, 7.2, true, drop(x, z, dia, dia)));
    } else if (lm.kind === 'gatehouse') {
      const [w, d] = [(lm.w ?? 34) * U, (lm.h ?? 16) * U];
      const wide = (w - GATE_OPENING) / 2;
      for (const side of [-1, 1]) {
        const off = side * (GATE_OPENING / 2 + wide / 2);
        const [tx, tz] = lm.across ? [x + off, z] : [x, z + off];
        stand(
          'old-stone',
          tx,
          tz,
          lm.across ? wide : d * 0.8,
          lm.across ? d * 0.8 : wide,
          ruined
            ? turnParts(
                buildScrapWall(wide, d * 0.7, () => 0.1, drop(tx, tz, wide, wide)),
                lm.across ? 0 : 1,
              )
            : buildTower(wide * 1.12, 8, false, drop(tx, tz, wide, wide)),
        );
      }
      const [aw, ad] = lm.across ? [GATE_OPENING, d * 0.74] : [d * 0.74, GATE_OPENING];
      stand('old-stone', x, z, aw, ad, turnParts(ruined ? buildScrapGate(GATE_OPENING, d) : buildGateArch(d), lm.across ? 0 : 1), false);
    } else if (lm.kind === 'prop' && lm.what) {
      const crystalGround = chunk.land?.grows === 'crystals' || fey;
      const what = lm.what === 'isru-refinery' && crystalGround ? 'aether-crucible' : lm.what;
      const [w, d] = STANDING[what] ?? [1, 1];
      const walkable = what === 'crater';
      put(what as PropKind, x, z, w, d, { turns: lm.turns ?? 0, ...(walkable ? { solid: false } : {}), ...(lm.label ? { label: lm.label } : {}) });
      if (what === 'isru-refinery' || what === 'aether-crucible') {
        const arcane = what === 'aether-crucible';
        isruStations.push({
          id: lm.id,
          label: arcane ? 'Aether Crucible' : 'ISRU Refinery',
          arcane,
          x,
          z,
        });
      }
      if (lm.landmarkId) {
        surfaceLandmarks.push({
          id: lm.landmarkId,
          label: lm.label ?? what,
          kind: lm.landmarkKind ?? 'impact-crater',
          x,
          z,
        });
      }
    } else if (lm.kind === 'signpost' && !chunk.curated) {
      put('signpost', x + 5, z - 2, 1.8, 0.3, { label: lm.label });
      if (lm.label)
        objects[objects.length - 1]!.plates = [{ text: lm.label, kit: chunk.kit ?? 'medieval', x: 0, y: 1.5, z: 0.06, w: 1.8, h: 0.4, t: 0.05 }];
    }
  }

  // Roads: pavement or verge below, then the driven part, then paint.
  const { runs: laid, junctions } = roadsOf(chunk);
  const runs =
    (later && !station) || ruined
      ? laid.map((r) => ({ ...r, kind: (later ? laterRoad : wornRoad)(r.kind) }))
      : industrial || steampunk
        ? laid.map((r) => ({ ...r, kind: industrialRoad(r.kind) }))
        : solarpunk
          ? laid.map((r) => ({ ...r, kind: solarpunkRoad(r.kind) }))
          : arcaneKit
            ? laid.map((r) => ({ ...r, kind: arcaneRoad(r.kind) }))
            : laid;
  const painted = later ? '#bdeeff' : ruined ? '#a9a79c' : solarpunk ? '#d1fae5' : arcaneKit ? '#67e8f9' : ZEBRA;
  const strip = (
    r: (typeof runs)[number],
    from: number,
    to: number,
    off: number,
    width: number,
    y: number,
    c: string,
    finish?: WallFinish,
    h = 0.01,
  ) => {
    const { x, z } = onRoad(r, (from + to) / 2, off);
    ground.push({ ...(r.axis === 'x' ? slab(x, z, to - from, width, y, c, finish) : slab(x, z, width, to - from, y, c, finish)), h });
  };
  for (const r of runs) strip(r, r.from, r.to, 0, roadWidth(r.kind), 0.006, r.kind.side, roadFinish(r.kind, chunk.kit).side);
  for (const r of runs)
    if (r.kind.city)
      for (const span of r.spans)
        for (const side of [-1, 1]) {
          const edge = carriageWidth(r.kind) / 2;
          // The kerb stands a little proud, and rain runs off along the gutter at its foot.
          strip(r, span.from, span.to, side * (edge + 0.08), 0.16, 0, shade(r.kind.side, 0.16), roadFinish(r.kind, chunk.kit).side, KERB);
          strip(r, span.from, span.to, side * (edge - 0.16), 0.32, 0.02, shade(r.kind.surface, -0.2));
        }
  for (const r of runs)
    for (const [a, b] of drivenBands(r.kind))
      strip(r, r.from, r.to, (a + b) / 2, b - a, 0.018, r.kind.surface, roadFinish(r.kind, chunk.kit).surface);
  // Where somebody dug up the road and closed it again: never quite the same colour.
  if (!station && !later)
    for (const r of runs)
      if (r.kind.city)
        r.spans.forEach((span, i) => {
          const at = (k: number) => speck(chunk.seed + Math.round(r.line) * 7 + i, k);
          if (span.to - span.from < 18) return;
          for (let k = 0; k < 2; k++) {
            const mid = span.from + 7 + at(k * 4) * (span.to - span.from - 14);
            const long = 1.4 + at(k * 4 + 1) * 3.4;
            const off = (at(k * 4 + 2) - 0.5) * (carriageWidth(r.kind) - 3);
            strip(
              r,
              mid - long / 2,
              mid + long / 2,
              off,
              0.8 + at(k * 4 + 3) * 0.8,
              0.0185,
              shade(r.kind.surface, -0.12),
              roadFinish(r.kind, chunk.kit).surface,
            );
          }
        });
  // What the later loops place hangs on how often `rnd` was asked before them: these streets had their stones laid one by
  // one, and lamps and benches have to stay where they were.
  if (industrial || steampunk) {
    for (const r of runs)
      for (const span of r.spans) for (let i = Math.min(48, Math.max(4, Math.floor((span.to - span.from) / 2.2))) * 15; i > 0; i--) rnd();
  } else if (arcaneKit) {
    // A line of light runs down the middle of the main ways.
    for (const r of runs) {
      if (!r.kind.main) continue;
      for (const span of r.spans) {
        const long = span.to - span.from;
        const rows = Math.min(36, Math.max(4, Math.floor(long / 3.0)));
        for (let i = 0; i < rows; i += 2) {
          const along = span.from + ((i + 0.5) / rows) * long;
          strip(r, along - 0.65, along + 0.65, 0, 0.14, 0.027, '#67e8f9');
        }
      }
    }
  } else if (solarpunk) {
    for (const r of runs) {
      if (!r.kind.city) continue;
      for (const span of r.spans) {
        const laneOff = carriageWidth(r.kind) / 2 - 0.8;
        for (const side of [-1, 1]) {
          strip(r, span.from, span.to, side * laneOff, 1.45, 0.025, '#2f9e66');
          strip(r, span.from, span.to, side * (laneOff - 0.72), 0.1, 0.029, '#f0fdf4');
        }
      }
    }
  }
  for (const r of runs) {
    if (industrial || steampunk || arcaneKit) break;
    const strips = stripsOf(r.kind);
    const lanes = strips.filter((s) => s.use === 'lane');
    for (const span of r.spans) {
      // Clear of the crossings at each corner.
      const from = span.from + (r.kind.city && span.from > r.from ? 4.2 : 0);
      const to = span.to - (r.kind.city && span.to < r.to ? 4.2 : 0);
      if (to - from < 2 || !r.kind.line) continue;
      for (const s of strips) if (s.use === 'parking') strip(r, from, to, s.at, s.w, 0.024, shade(r.kind.surface, 0.07));
      lanes.slice(1).forEach((s, i) => {
        const [before, at] = [lanes[i]!, s.at - s.w / 2];
        if (before.dir !== s.dir && r.kind.main && lanes.length > 2) {
          for (const k of [-0.13, 0.13]) strip(r, from, to, at + k, 0.12, 0.03, r.kind.line!);
          return;
        }
        const n = Math.max(1, Math.round((to - from) / 8));
        const pitch = (to - from) / n;
        for (let q = 0; q < n; q++)
          strip(r, from + (q + 0.3) * pitch, from + (q + 0.7) * pitch, at, 0.13, 0.03, before.dir === s.dir ? painted : r.kind.line!);
      });
    }
  }
  // Where the town ends, the pavement closes in on the narrower road that goes on.
  for (const r of runs)
    for (const [kind, end, inward] of [
      [r.narrows.start, r.from, 1],
      [r.narrows.end, r.to, -1],
    ] as const) {
      if (!kind) continue;
      const [wide, slim] = [carriageWidth(r.kind) / 2, carriageWidth(kind) / 2];
      for (const side of [-1, 1]) {
        const p = (along: number, off: number): [number, number] => {
          const q = onRoad(r, along, off * side);
          return [q.x, q.z];
        };
        const wedge = [p(end + inward * TAPER, wide + 0.18), p(end, wide + 0.18), p(end, slim)];
        // Always the same way round, so it faces up.
        const area = (wedge[1]![0] - wedge[0]![0]) * (wedge[2]![1] - wedge[0]![1]) - (wedge[1]![1] - wedge[0]![1]) * (wedge[2]![0] - wedge[0]![0]);
        poly(0.047, r.kind.side, area > 0 ? wedge : wedge.reverse());
      }
    }
  // Zebra crossings wherever an avenue meets another road (skip on industrial, steampunk, and arcane streets).
  for (const j of junctions) {
    if (industrial || steampunk || arcaneKit) break;
    if (!(j.across.city && j.down.city && (j.across.main || j.down.main))) continue;
    for (const [on, axis, line, box, dir, kind] of [
      [j.arms.e, 'x', j.z, j.x + j.hx, 1, j.across],
      [j.arms.w, 'x', j.z, j.x - j.hx, -1, j.across],
      [j.arms.s, 'z', j.x, j.z + j.hz, 1, j.down],
      [j.arms.n, 'z', j.x, j.z - j.hz, -1, j.down],
    ] as const) {
      if (!on) continue;
      const wide = carriageWidth(kind);
      const bars = Math.round(wide / 1.25);
      const put = (near: number, far: number, off: number, w: number) => {
        const { x, z } = onRoad({ axis, line }, box + (dir * (near + far)) / 2, off);
        ground.push(axis === 'x' ? slab(x, z, far - near, w, 0.032, painted) : slab(x, z, w, far - near, 0.032, painted));
      };
      // Some of the bars have worn away where nobody repaints them.
      for (let i = 0; i < bars; i++) if (!ruined || rnd() > 0.4) put(0.5, 2.7, ((i + 0.5) / bars - 0.5) * wide, 0.62);
      // Traffic coming up to the corner stops here.
      const coming = stripsOf(kind).filter((s) => s.use === 'lane' && s.dir === -dir);
      if (coming.length) put(3.4, 3.75, coming.reduce((n, s) => n + s.at, 0) / coming.length, coming.reduce((n, s) => n + s.w, 0) - 0.3);
    }
  }
  for (const lm of chunk.landmarks)
    if (lm.kind === 'bridge') {
      const [x, z] = at(lm.x, lm.y);
      const len = RIVER_HALF_WIDTH * 2 + 5;
      const half = ((lm.w ?? 26) * U) / 2;
      bridges.push({ x, half });
      const over = runs.find((r) => r.axis === 'z' && Math.abs(r.line - x) < 1);
      ground.push(slab(x, z, half * 2 + 0.6, len, 0.02, '#b7a88f'));
      if (over) for (const [a, b] of drivenBands(over.kind)) strip(over, z - len / 2, z + len / 2, (a + b) / 2, b - a, 0.028, over.kind.surface);
      for (const side of [-1, 1])
        objects.push({
          id: `${chunk.key}:rail:${lm.id}:${side}`,
          kind: 'awning',
          x: x + side * (half + 0.2),
          y: 0,
          z,
          w: 0.3,
          d: len,
          h: 1.05,
          parts: [{ s: 'box', x: 0, y: 0, z: 0, w: 0.3, h: 1.05, d: len, c: '#c8b99c' }],
          solid: true,
        });
    }

  const makeModularObject = (
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    front: 'south' | 'north',
    bp: BuildingBlueprint,
    midParts: PropPart[],
    named?: { placeId: string; label: string },
    /** Pipes and the like that the town has hung on it: they stay when you come close. */
    fittings: PropPart[] = [],
  ): OutdoorObject => {
    const far = buildFarHull(bp);
    const walkable = !deck && !outpost && !offworld;
    if (walkable) modularSolids.push(...perimeterWallSolids(bp, x, z, 0));
    return {
      id,
      kind: 'building',
      x,
      y: 0,
      z,
      w,
      d,
      h: midParts.reduce((m, p) => Math.max(m, p.y + p.h), 0),
      parts: midParts,
      solid: !walkable,
      houseFall: 0,
      blueprint: bp,
      lod: {
        far,
        mid: midParts,
        nearBuilder: () => [...buildNearModularShell(bp, named), ...onOutside(fittings, bp)],
        interiorBuilder: (() => {
          let cached: ModularInteriorResult | null = null;
          return (own) => (own ? buildModularInterior(bp, x, z, 0, own) : (cached ??= buildModularInterior(bp, x, z, 0)));
        })(),
      },
      ...(named ? { label: named.label, placeId: named.placeId } : {}),
      ...(deck && !deck.length ? { afloat: true as const } : {}),
    };
  };
  const resolveExternalRooms = (placeId: string | undefined, placeKind: string, storeys: number) => {
    const exts = externalBuildingExtensionsOf();
    for (const ext of exts) {
      const rooms = ext.resolveRooms?.({
        ...(placeId ? { placeId } : {}),
        placeKind,
        kit: chunk.kit ?? 'modern',
        storeys,
      });
      if (rooms?.length) return rooms;
    }
    if (placeId) {
      const realRooms = roomsForPlace?.(placeId);
      if (realRooms?.length) return realRooms;
    }
    return undefined;
  };
  const clearPropsInside = (bx: number, bz: number, bw: number, bd: number) => {
    const hw = bw / 2;
    const hd = bd / 2;
    for (let i = objects.length - 1; i >= 0; i--) {
      const o = objects[i]!;
      if (o.kind === 'building' || o.kind === 'signpost') continue;
      if (Math.abs(o.x - bx) < hw + o.w / 2 && Math.abs(o.z - bz) < hd + o.d / 2) {
        objects.splice(i, 1);
      }
    }
  };
  const raise = (
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    style: FacadeStyle,
    front: 'south' | 'north',
    named?: { placeId: string; label: string },
    kind?: string,
    tended = false,
  ) => {
    const seed = chunk.seed + objects.length * 53;
    const placeKind = kind ?? (named ? 'venue' : 'infill');
    const extRooms = named?.placeId ? resolveExternalRooms(named.placeId, placeKind, style.floors) : undefined;
    const bp = blueprintFor({
      id,
      ...(named?.placeId ? { placeId: named.placeId } : {}),
      category: named ? inferBuildingCategory(placeKind) : 'infill',
      placeKind,
      kit: chunk.kit ?? 'modern',
      w,
      d,
      storeys: outpost || style.floors === 1 ? 1 : station ? Math.min(3, style.floors) : style.floors,
      front,
      ...(ruined || !chunk.kit ? { wallColor: style.wall, roofColor: style.roof, trimColor: style.trim } : {}),
      ...(style.awning ? { awning: style.awning } : {}),
      ...(style.pitched !== undefined ? { pitched: style.pitched } : {}),
      ...(style.shopfront !== undefined ? { shopfront: style.shopfront } : {}),
      ...(ruined ? { tended } : {}),
      ...(extRooms ? { externalRooms: extRooms } : {}),
      ...scaleFields(named?.placeId),
      seed,
    });
    const built = buildMidFacade(bp, { named: !!named, land: chunk.land });
    const flip = front === 'north' ? 2 : 0;
    const unflippedExtra: PropPart[] = [];
    if (!later && !outpost && !offworld && !old && !primitive && !solarpunk && !arcaneKit && !deck && !chunk.works) {
      const wallTop = 0.3 + bp.storeys * bp.storeyH;
      const dressed = isDressed(bp);
      unflippedExtra.push(...buildingDrainageParts(w, d, wallTop, !!pipes?.net?.sewage, !dressed || bp.roof === 'flat'));
      const hasChimney = named ? kind === 'home' || ruined : style.floors <= 2 || !!ruined;
      const hasAc = !ruined && !old && !industrial && !steampunk && !!named && kind !== 'park' && kind !== 'quay';
      const climate = buildingClimateParts(w, d, wallTop, hasChimney && !dressed, hasAc);
      unflippedExtra.push(...climate.parts);
      if (climate.chimneyTop) {
        const signF = front === 'north' ? -1 : 1;
        chimneys.push({
          x: x + climate.chimneyTop.x * signF,
          y: climate.chimneyTop.y,
          z: z + climate.chimneyTop.z * signF,
          ...(named?.placeId ? { placeId: named.placeId } : {}),
        });
      }
    }
    const smoke = chimneyTop(bp);
    if (smoke) {
      const turned = front === 'north' ? -1 : 1;
      chimneys.push({ x: x + smoke.x * turned, y: smoke.y, z: z + smoke.z * turned, ...(named ? { placeId: named.placeId } : {}) });
    } else if (old && !deck && named && kind === 'home') {
      const top = Math.max(4.5, ...built.map((p) => p.y + p.h));
      chimneys.push({ x: x - w * 0.2, y: top, z, placeId: named.placeId });
    }
    const fittings = turnParts(unflippedExtra, flip);
    const mid = fittings.length ? [...built, ...fittings] : built;
    clearPropsInside(x, z, w, d);
    objects.push(makeModularObject(id, x, z, w, d, front, bp, mid, named, fittings));
  };
  const standBuilding = (
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    built: PropPart[],
    front: 'south' | 'north',
    named?: { placeId: string; label: string },
    bp?: BuildingBlueprint,
  ) => {
    // A house with a plan has been turned to the street already.
    if (bp) {
      clearPropsInside(x, z, w, d);
      objects.push(makeModularObject(id, x, z, w, d, front, bp, built, named));
      return;
    }
    const parts = turnParts(built, front === 'north' ? 2 : 0);
    objects.push({
      id,
      kind: 'building',
      x,
      y: 0,
      z,
      w,
      d,
      h: parts.reduce((m, p) => Math.max(m, p.y + p.h), 0),
      parts,
      solid: true,
      ...(named ? { label: named.label, placeId: named.placeId } : {}),
      ...(deck && !deck.length ? { afloat: true as const } : {}),
    });
  };
  for (const pl of chunk.plots) {
    const [x, z] = at(pl.x, pl.y);
    const w = pl.w * U;
    const d = pl.h * U;
    const sign = pl.front === 'south' ? 1 : -1;
    const openAir = OPEN_AIR.has(pl.kind);
    doors.push({
      placeId: pl.placeId,
      label: pl.name,
      x,
      z: openAir ? z + d * 0.1 : z + sign * (d / 2 + 0.95),
      openAir,
      ...(openAir ? { area: { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 } } : {}),
    });
    if (old || primitive) {
      const named = { placeId: pl.placeId, label: pl.name };
      if (!openAir) {
        const seed = chunk.seed + objects.length * 53;
        const targetStoreys = pl.kind === 'pub' || pl.kind === 'library' || pl.kind === 'shop' || pl.kind === 'home' ? 2 : 1;
        const extRooms = resolveExternalRooms(pl.placeId, pl.kind, targetStoreys);
        const bp = blueprintFor({
          id: `${chunk.key}:plot:${pl.placeId}`,
          placeId: pl.placeId,
          category: inferBuildingCategory(pl.kind),
          placeKind: pl.kind,
          kit: primitive ? 'primitive' : 'medieval',
          w,
          d,
          storeys: targetStoreys,
          front: pl.front,
          ...(extRooms ? { externalRooms: extRooms } : {}),
          ...scaleFields(pl.placeId),
          seed,
        });
        const built = buildMidFacade(bp, { named: true, land: chunk.land });
        standBuilding(`${chunk.key}:plot:${pl.placeId}`, x, z, w, d, built, pl.front, named, bp);
        if (primitive) put('wood-pile', x + w * 0.36, z + sign * (d / 2 + 0.8), 1.4, 0.6);
        else if (pl.kind === 'pub') put('barrels', x - w * 0.36, z + sign * (d / 2 + 0.9), 1.1, 0.7);
        else if (pl.kind === 'mill') put('cart', x - w * 0.5 - 1.6, z + d * 0.2, 1.6, 3);
        else if (pl.kind === 'stable') put('hay', x + w * 0.38, z + sign * (d / 2 + 0.9), 1.4, 0.9);
        else if (pl.kind === 'home') put('wood-pile', x + w * 0.36, z + sign * (d / 2 + 0.6), 1.8, 0.6);
      } else if (pl.kind === 'park') {
        ground.push(slab(x, z, w, d, 0.004, '#8fba74'));
        put('oak', x - w * 0.2, z + d * 0.1, 0.9, 0.9);
        for (const f of [-0.42, 0.42]) put('birch', x + w * f, z + d * 0.38, 0.7, 0.7);
        if (primitive) {
          put('campfire', x, z - d * 0.14, 1.1, 1.1);
          put('wood-pile', x + w * 0.22, z - d * 0.14, 1.4, 0.6);
        } else {
          for (const f of [-0.02, 0.2]) put('bench', x + w * f, z - d * 0.14, 1.8, 0.5);
        }
        for (let i = 0; i < 16; i++) put('flowers', x + (rnd() - 0.5) * w * 0.94, z + (rnd() - 0.2) * d * 0.7, 0.8, 0.7, { solid: false });
      } else if (pl.kind === 'farm') {
        ground.push(slab(x, z, w, d, 0.004, '#b7a276'), slab(x + w * 0.2, z + d * 0.16, w * 0.52, d * 0.54, 0.012, '#94723f'));
        doors[doors.length - 1]!.garden = { x: x + w * 0.2, z: z + d * 0.16 };
        const barnBp = blueprintFor({
          id: `${chunk.key}:barn:${pl.placeId}`,
          placeId: pl.placeId,
          category: 'barn',
          placeKind: 'barn',
          kit: 'medieval',
          w: 12,
          d: 9,
          storeys: 1,
          front: pl.front,
          ...scaleFields(pl.placeId),
          seed: chunk.seed,
        });
        standBuilding(
          `${chunk.key}:barn:${pl.placeId}`,
          x - w * 0.3,
          z + d * 0.1,
          12,
          9,
          turnParts(buildBarn(12, 9, chunk.seed), pl.front === 'north' ? 2 : 0),
          pl.front,
          undefined,
          barnBp,
        );
        put('hay-rick', x - w * 0.3, z + d * 0.39, 3.2, 3.2);
        put('cart', x - w * 0.09, z - d * 0.24, 1.6, 3, { turns: 1 });
        put('scarecrow', x + w * 0.42, z + d * 0.38, 0.7, 0.4);
        // A fence along the back and the far side; the front stays open.
        for (let i = 0; i < 12; i++) put('fence', x + ((i + 0.5) / 12 - 0.5) * w, z + d / 2 - 0.2, w / 12, 0.14);
        for (let i = 0; i < 8; i++) put('fence', x + w / 2 - 0.2, z + ((i + 0.5) / 8 - 0.5) * d, d / 8, 0.14, { turns: 1 });
      } else if (pl.kind === 'camp') {
        ground.push(slab(x, z, w * 0.6, d * 0.6, 0.012, '#a08a5e'));
        put('campfire', x, z, 1, 1);
        put('tent', x + w * 0.2, z + d * 0.24, 3, 2.6, { turns: 2 });
        put('wood-pile', x + w * 0.1, z - d * 0.26, 1.8, 0.6);
        put('barrels', x + w * 0.3, z - d * 0.1, 1.1, 0.7);
        for (const [fx, fz] of [[-0.3, 0.4], [0, 0.44], [0.4, 0.4], [0.44, 0.02], [0.4, -0.36], [0.06, -0.44], [-0.34, -0.42]] as const) put(rnd() > 0.5 ? 'oak' : 'birch', x + w * fx, z + d * fz, 0.8, 0.8); // prettier-ignore
      } else if (pl.kind === 'yard') {
        ground.push(slab(x, z, w, d, 0.012, '#cdb98c'));
        for (const f of [-0.34, -0.12, 0.12, 0.34]) put('straw-man', x + w * f, z + d * 0.28, 0.7, 0.4);
        put('barrels', x - w * 0.42, z - d * 0.1, 1.1, 0.7);
        put('bench', x + w * 0.38, z - d * 0.1, 1.7, 0.5, { turns: 1 });
        for (let i = 0; i < 9; i++) put('fence', x + ((i + 0.5) / 9 - 0.5) * w, z + d / 2 - 0.2, w / 9, 0.14);
        for (const side of [-1, 1])
          for (let i = 0; i < 7; i++) put('fence', x + (side * w) / 2, z + ((i + 0.5) / 7 - 0.5) * d, d / 7, 0.14, { turns: 1 });
      }
    } else if (ruined && openAir) {
      layRuinedGround(pl, { x, z, w, d, sign }, { ground, put, raise, rnd, key: chunk.key, garden: (at) => (doors[doors.length - 1]!.garden = at) });
    } else if (pl.kind === 'pasture') {
      // Grass, a shelter at the back, and a fence with a wide way in.
      ground.push(slab(x, z, w, d, 0.004, '#96ab8a'));
      raise(`${chunk.key}:shelter:${pl.placeId}`, x + w * 0.34, z - sign * d * 0.34, 7, 5, { ...SHOP, floors: 1 }, pl.front);
      put('hay-rick', x + w * 0.1, z - sign * d * 0.36, 2.4, 2.4);
      put('planter', x - w * 0.2, z - sign * d * 0.3, 2.6, 0.8);
      for (let i = 0; i < 26; i++)
        put(i % 4 ? 'grass' : 'flowers', x + (rnd() - 0.5) * w * 0.92, z + (rnd() - 0.5) * d * 0.9, 0.9, 0.5, { solid: false });
      for (let i = 0; i < 12; i++) {
        put('fence', x + ((i + 0.5) / 12 - 0.5) * w, z - sign * (d / 2 - 0.2), w / 12, 0.14);
        if (i < 4 || i > 7) put('fence', x + ((i + 0.5) / 12 - 0.5) * w, z + sign * (d / 2 - 0.2), w / 12, 0.14);
      }
      for (const side of [-1, 1])
        for (let i = 0; i < 8; i++) put('fence', x + side * (w / 2 - 0.2), z + ((i + 0.5) / 8 - 0.5) * d, d / 8, 0.14, { turns: 1 });
    } else if (barren && pl.kind === 'park') {
      // Landing pad / crystal circle on lunar & Martian grounds — zero Earth grass, trees, benches, bins, or streetlamps.
      if (chunk.land?.grows === 'crystals') {
        ground.push(slab(x, z, w * 0.92, d * 0.92, 0.008, shade(chunk.land.grass ?? '#9e97b8', 0.14)));
        for (const [fx, fz] of [
          [-0.36, -0.32],
          [0.36, -0.32],
          [-0.36, 0.32],
          [0.36, 0.32],
        ] as const)
          put('standing-crystal', x + w * fx, z + d * fz, 1.8, 1.8);
      } else {
        const hasPadHere = chunk.landmarks.some((l) => l.kind === 'paving' && l.what === 'pad' && Math.hypot(l.x - pl.x, l.y - pl.y) < 12);
        if (!hasPadHere) {
          layPad(ground, x, z, w * 0.96, d * 0.94);
          for (const [fx, fz] of [
            [-0.44, -0.4],
            [0.44, -0.4],
            [-0.44, 0.4],
            [0.44, 0.4],
          ] as const)
            put('floodlight', x + w * fx, z + d * fz, 0.9, 0.9);
        }
      }
    } else if (fey && pl.kind === 'park') {
      ground.push(slab(x, z, w, d, 0.006, '#366662'));
      for (const [fx, fz] of [
        [-0.38, -0.34],
        [0.38, -0.34],
        [-0.38, 0.34],
        [0.38, 0.34],
      ] as const)
        put('standing-crystal', x + w * fx, z + d * fz, 1.8, 1.8);
      put('ley-stone', x - w * 0.18, z - d * 0.1, 1.8, 1.8);
      put('glow-pod', x + w * 0.2, z + d * 0.12, 0.6, 0.6);
      for (let i = 0; i < 10; i++) put('flowers', x + (rnd() - 0.5) * w * 0.85, z + (rnd() - 0.5) * d * 0.8, 0.8, 0.7, { solid: false });
    } else if (alien && chunk.land?.grows === 'caps' && pl.kind === 'park') {
      // Glass on either side of a path through the middle, taller toward the edges.
      ground.push(slab(x, z, w, d, 0.004, '#8fba74'), slab(x, z, 2.4, d, 0.012, '#c9c1cf'), slab(x, z, w * 0.94, 2, 0.013, '#c9c1cf'));
      const across = Math.round(w / 2.6);
      for (let i = 0; i < across; i++)
        for (let k = 0; k < Math.round(d / 2.6); k++) {
          const [fx, fz] = [((i + 0.2 + rnd() * 0.6) / across - 0.5) * 0.98, ((k + 0.2 + rnd() * 0.6) / Math.round(d / 2.6) - 0.5) * 0.98];
          if (Math.abs(fx * w) < 1.9 || Math.abs(fz * d) < 1.7 || rnd() < 0.24) continue;
          put(rnd() < 0.72 ? 'reeds' : rnd() < 0.5 ? 'flowers' : 'bush', x + fx * w, z + fz * d, 1.1 + Math.abs(fx) * 1.4, 0.7, { solid: false });
        }
      for (const f of [-0.46, 0.46]) for (const g of [-0.36, 0.38]) put('tree', x + w * f, z + d * g, 0.8, 0.8);
      for (const side of [-1, 1]) put('bench', x + side * 3.4, z - 1.7, 1.7, 0.55);
    } else if (pl.kind === 'ship') {
      standBuilding(
        `${chunk.key}:plot:${pl.placeId}`,
        x,
        z,
        w,
        d,
        buildCraft(w, d, SHIP_PAINT, { named: true, flying: deck?.length === 0 }),
        pl.front,
        {
          placeId: pl.placeId,
          label: pl.name,
        },
      );
    } else if (pl.kind === 'quay') {
      pier(x, z + 1, w, d + 4);
      put('crates', x - w * 0.34, z, 1.6, 1);
      put('bench', x + w * 0.22, z - 0.6, 1.7, 0.55);
    } else if (pl.kind === 'yard') {
      ground.push(slab(x, z, w, d, 0.014, '#b3a991'));
      for (const f of [-0.36, -0.12, 0.3]) put('crates', x + w * f, z - d * 0.34, 1.6, 1);
    } else if (pl.kind === 'farm') {
      // Turned earth in the middle, a shed at one side, and a fence round the back.
      const away = chunk.kit === 'otherworld';
      ground.push(
        slab(x, z, w, d, 0.004, away ? '#9c86a4' : '#a9b57c'),
        slab(x + w * 0.14, z - sign * d * 0.1, w * 0.56, d * 0.56, 0.012, '#6f5746'),
      );
      doors[doors.length - 1]!.garden = { x: x + w * 0.14, z: z - sign * d * 0.1 };
      raise(`${chunk.key}:shed:${pl.placeId}`, x - w * 0.36, z - sign * d * 0.2, 7, 5, { ...SHOP, floors: 1 }, pl.front);
      put('crates', x - w * 0.34, z + sign * d * 0.12, 1.6, 1);
      if (away) for (const f of [-0.44, 0.46]) put('glow-pod', x + w * f, z - sign * d * 0.42, 0.6, 0.6);
      for (let i = 0; i < 12; i++) put('fence', x + ((i + 0.5) / 12 - 0.5) * w, z - sign * (d / 2 - 0.2), w / 12, 0.14);
      for (let i = 0; i < 8; i++) put('fence', x + w / 2 - 0.2, z + ((i + 0.5) / 8 - 0.5) * d, d / 8, 0.14, { turns: 1 });
    } else if (pl.kind === 'range') {
      // From the street: the cabin and the way in, the line, a long strip of nothing, the targets, and earth to stop everything.
      const back = pl.front === 'south' ? 2 : 0;
      ground.push(slab(x, z, w, d, 0.004, '#93a86f'), slab(x, z + sign * d * 0.25, w, d * 0.22, 0.012, '#b9b3a6'));
      ground.push(slab(x, z + sign * d * 0.145, w * 0.9, 0.16, 0.018, '#d8573f'));
      put('earth-bank', x, z - sign * d * 0.44, w * 0.96, d * 0.1, { turns: 2 - back });
      for (const f of [-0.36, -0.18, 0, 0.18, 0.36]) {
        put('target', x + w * f, z - sign * d * 0.36, 0.62, 0.2, { turns: 2 - back, stand: { x: x + w * f, z: z + sign * d * 0.18 } });
        // Beside whoever is shooting, never in front of them.
        if (f < 0.3) put('firing-bench', x + w * (f + 0.09), z + sign * d * 0.19, 1.5, 0.6, { turns: 2 - back });
      }
      for (const side of [-1, 1])
        for (let i = 0; i < 6; i++)
          put('fence', x + (side * w) / 2, z + sign * d * (((i + 0.5) / 6) * 0.86 - 0.4), (d * 0.86) / 6, 0.14, { turns: 1 });
      put('range-flag', x + w * 0.46, z + sign * d * 0.3, 0.4, 0.4);
      const [cw, cd] = [w * 0.34, d * 0.14];
      raise(`${chunk.key}:plot:${pl.placeId}`, x - w * 0.3, z + sign * d * 0.42, cw, cd, { ...SHOP, floors: 1 }, pl.front, {
        placeId: pl.placeId,
        label: pl.name,
      });
      doors[doors.length - 1]!.z = z + sign * d * 0.27;
    } else if (pl.kind === 'car-lot') {
      ground.push(slab(x, z, w, d, 0.014, '#8d949c'));
      raise(`${chunk.key}:plot:${pl.placeId}`, x, z - d * 0.25, w * 0.6, d * 0.42, { ...SHOP, floors: 1 }, pl.front, {
        placeId: pl.placeId,
        label: pl.name,
      });
      for (const [i, f] of [-0.38, -0.2, 0.2, 0.38].entries())
        put('car', x + w * f, z + d * 0.24, 1.8, 4, { accent: ['#c65f5f', '#4f7ea8', '#e0c15c', '#7fa39a'][i] });
      doors[doors.length - 1]!.z = z - d * 0.25 + d * 0.21 + 0.95;
    } else if (pl.kind !== 'park') {
      raise(
        `${chunk.key}:plot:${pl.placeId}`,
        x,
        z,
        w,
        d,
        FACADES[pl.kind] ?? SHOP,
        pl.front,
        { placeId: pl.placeId, label: pl.name },
        pl.kind,
        tendedAt(pl.x, pl.y),
      );
      if (pl.kind === 'cafe' && !ruined) for (const f of [-0.32, 0.32]) put('table', x + w * f, z + sign * (d / 2 + 1.4), 0.7, 0.7);
      put('bush', x - w * 0.5 - 0.7, z + sign * d * 0.36, 1.1, 0.8, { solid: false });
    }
  }
  chunk.infill.forEach((b, i) => {
    const [x, z] = at(b.x, b.y);
    if (old || primitive) {
      const [w, d] = [b.w * U, b.h * U];
      const seed = chunk.seed + i * 53;
      const bp = blueprintFor({
        id: `${chunk.key}:infill:${i}`,
        category: 'infill',
        placeKind: 'infill',
        kit: primitive ? 'primitive' : 'medieval',
        w,
        d,
        storeys: b.floors,
        front: b.front,
        ...scaleFields(),
        seed,
      });
      const midInfill = buildMidFacade(bp, { named: false, land: chunk.land });
      standBuilding(`${chunk.key}:infill:${i}`, x, z, w, d, midInfill, b.front, undefined, bp);
      return;
    }
    const wall = INFILL_WALLS[Math.floor(rnd() * INFILL_WALLS.length)]!;
    raise(
      `${chunk.key}:infill:${i}`,
      x,
      z,
      b.w * U,
      b.h * U,
      { wall, roof: shade(wall, -0.5), trim: '#f3ead9', floors: b.floors, pitched: rnd() > 0.5, ...(ruined ? { shopfront: rnd() < 0.3 } : {}) },
      b.front,
      undefined,
      undefined,
      tendedAt(b.x, b.y),
    );
  });

  if (chunk.field) {
    const paved = [...chunk.landmarks.filter((l) => l.kind === 'paving'), ...(chunk.halls ?? [])];
    for (let i = 0; i < 210; i++) {
      const [px, py] = [rnd() * 512, rnd() * 512];
      if (paved.some((l) => Math.abs(l.x - px) < l.w! / 2 + 3 && Math.abs(l.y - py) < l.h! / 2 + 3)) continue;
      // Trees only on the far side of the road, out of everybody's way.
      const tree = py > 300 && i % 9 === 0;
      if (tree) put(i % 2 ? 'oak' : 'birch', ...at(px, py), 0.7, 0.7);
      else put(i % 5 ? 'grass' : 'flowers', ...at(px, py), 0.9, 0.5, { solid: false });
    }
  }
  // Street furniture along the avenues, kept off the crossings, doorways and shop awnings
  if (chunk.curated) {
    const free = (x: number, z: number) =>
      !objects.some((o) => (o.solid || o.kind === 'building') && Math.abs(o.x - x) < o.w / 2 + 0.9 && Math.abs(o.z - z) < o.d / 2 + 0.9) &&
      !doors.some((q) => !q.openAir && Math.abs(q.x - x) < 1.6 && Math.abs(q.z - z) < 1.8);
    const freeTree = (x: number, z: number) =>
      free(x, z) &&
      !objects.some(
        (o) => o.kind === 'building' && Math.abs(o.x - x) < o.w / 2 + 2.35 && Math.abs(o.z - z) < o.d / 2 + (o.blueprint?.hasAwning ? 3.4 : 2.35),
      ) &&
      !doors.some((q) => !q.openAir && Math.hypot(q.x - x, q.z - z) < 2.6);
    if (old) dressOldStreets(chunk, runs, water, doors, at, put, free, rnd);
    else if (primitive) {
      // Natural Neolithic camp foliage & stacked firewood — zero modern lamps, curbs, bins, or cars.
      for (let i = 0; i < 36; i++) {
        const [tx, tz] = at(24 + rnd() * 464, 24 + rnd() * 464);
        if (!free(tx, tz)) continue;
        if (i % 4 === 0) put(i % 8 === 0 ? 'oak' : 'birch', tx, tz, 0.8, 0.8);
        else if (i % 9 === 0) put('wood-pile', tx, tz, 1.3, 0.6);
        else put(i % 3 === 0 ? 'flowers' : 'grass', tx, tz, 0.9, 0.5, { solid: false });
      }
    } else if (ruined) dressRuinedStreets(chunk, runs, doors, at, put, free, rnd, tendedAt, ground);
    else if (barren) {
      // Sparse regolith rocks & shallow craters outside the landing pad — zero modern street furniture.
      for (let i = 0; i < 14; i++) {
        const [rx, rz] = at(28 + rnd() * 456, 28 + rnd() * 456);
        if (!free(rx, rz)) continue;
        if (i % 5 === 0) put('crater', rx, rz, 5.2 + rnd() * 2.8, 5.2 + rnd() * 2.8, { solid: false });
        else put('space-rock', rx, rz, 0.9 + rnd() * 1.1, 0.9 + rnd() * 1.1);
      }
    } else if (fey) {
      // Luminous twilight flora & mossy stones — zero modern lamps, bins, benches, or cars.
      for (let i = 0; i < 24; i++) {
        const [fx, fz] = at(28 + rnd() * 456, 28 + rnd() * 456);
        if (!free(fx, fz)) continue;
        if (i % 6 === 0) put('glow-pod', fx, fz, 0.6, 0.6);
        else if (i % 3 === 0) put('flowers', fx, fz, 0.8, 0.7, { solid: false });
        else put('grass', fx, fz, 0.9, 0.5, { solid: false });
      }
    } else if (!station && !alien)
      for (const r of runs)
        for (const span of r.spans) {
          if (!r.kind.city) continue;
          const kerb = carriageWidth(r.kind) / 2 + 0.5;
          // Lamps and trees stand opposite each other all the way down, with a bench or bin now and then.
          const n = Math.floor((span.to - span.from - 9) / 8);
          for (let i = 0; i <= n; i++)
            for (const side of [-1, 1]) {
              const { x, z } = onRoad(r, (span.from + span.to) / 2 + (i - n / 2) * 8, side * kerb);
              if (!free(x, z)) continue;
              const pick = (i + (side > 0 ? 1 : 0)) % 2;
              if (pick === 0) {
                if (industrial || steampunk) {
                  const gParts: PropPart[] = [
                    cyl(0, 0, 0, 0.1, 3.1, steampunk ? '#854d0e' : '#27272a', 0.6),
                    cyl(0, 3.05, 0, 0.21, 0.46, '#fde68a', 0.9, true),
                    cyl(0, 3.48, 0, 0.25, 0.14, '#27272a', 0.3),
                  ];
                  objects.push({
                    id: `${chunk.key}:gaslamp:${objects.length}`,
                    kind: 'street-lamp',
                    x,
                    y: 0,
                    z,
                    w: 0.42,
                    d: 0.42,
                    h: 3.6,
                    parts: gParts,
                    solid: true,
                  });
                } else if (arcaneKit) {
                  const aParts: PropPart[] = [
                    cyl(0, 0, 0, 0.14, 2.9, '#d9d4c7', 0.7),
                    cyl(0, 2.9, 0, 0.18, 0.7, '#38bdf8', 0.2, true),
                    cyl(0, 2.82, 0, 0.22, 0.12, '#ca8a04', 1),
                  ];
                  objects.push({
                    id: `${chunk.key}:crystalpylon:${objects.length}`,
                    kind: 'street-lamp',
                    x,
                    y: 0,
                    z,
                    w: 0.44,
                    d: 0.44,
                    h: 3.6,
                    parts: aParts,
                    solid: true,
                  });
                } else if (solarpunk) {
                  const sParts: PropPart[] = [
                    box(0, 0, 0, 0.24, 2.6, 0.24, '#92623a'),
                    box(0, 2.6, 0, 0.9, 0.08, 0.65, '#1e3a5f'),
                    box(0, 2.48, 0, 0.32, 0.12, 0.32, '#a7f3d0', true),
                  ];
                  objects.push({
                    id: `${chunk.key}:solarlamp:${objects.length}`,
                    kind: 'street-lamp',
                    x,
                    y: 0,
                    z,
                    w: 0.9,
                    d: 0.65,
                    h: 2.7,
                    parts: sParts,
                    solid: true,
                  });
                } else {
                  put('street-lamp', x, z, 0.3, 0.3);
                }
              } else if (solarpunk && i % 4 === 1) {
                // Roadside photovoltaic solar shade pergola
                const spParts: PropPart[] = [
                  box(-0.9, 0, 0, 0.16, 2.5, 0.16, '#92623a'),
                  box(0.9, 0, 0, 0.16, 2.5, 0.16, '#92623a'),
                  box(0, 2.5, 0, 2.4, 0.12, 1.5, '#e2e8f0'),
                  box(0, 2.58, 0, 2.15, 0.08, 1.3, '#1e3a5f'),
                ];
                objects.push({
                  id: `${chunk.key}:solarcanopy:${objects.length}`,
                  kind: 'bench',
                  x,
                  y: 0,
                  z,
                  w: 2.4,
                  d: 1.5,
                  h: 2.66,
                  parts: spParts,
                  solid: false,
                });
              } else if (rnd() < (r.kind.main || solarpunk ? 0.8 : 0.5) && freeTree(x, z)) {
                ground.push(slab(x, z, 1, 1, 0.014, solarpunk ? '#4b8d4d' : '#8a7d63'));
                const streetKit = solarpunk
                  ? 'solarpunk'
                  : arcaneKit
                    ? 'arcane'
                    : steampunk
                      ? 'steampunk'
                      : industrial
                        ? 'industrial'
                        : chunk.biome || 'modern';
                put(biomeTreeKind(streetKit, chunk.seed + i * 31 + side * 7, 'street'), x, z, 0.7, 0.7);
              } else if (rnd() > 0.5) put('bin', x, z, 0.5, 0.5);
              else put('bench', x, z, 1.6, 0.5, { turns: r.axis === 'x' ? (side > 0 ? 2 : 0) : side > 0 ? 1 : 3 });
            }
          // Skip parked modern sedans on pre-car/steampunk/solarpunk/arcane streets.
          if (industrial || steampunk || solarpunk || arcaneKit) continue;
          for (const s of stripsOf(r.kind)) {
            if (s.use !== 'parking') continue;
            for (let q = span.from + 9; q < span.to - 8; q += 6) {
              if (rnd() > (r.kind.main ? 0.5 : 0.42)) continue;
              if ((r.narrows.start && q < r.from + TAPER + 6) || (r.narrows.end && q > r.to - TAPER - 6)) continue;
              const { x, z } = onRoad(r, q + rnd() * 0.6, s.at);
              put('car', x, z, 1.8, 4.1, {
                turns: Math.round((laneYaw(r.axis, s.at > 0 ? 1 : -1) / Math.PI) * 2 + 4) % 4,
                accent: CAR_COLORS[Math.floor(rnd() * CAR_COLORS.length)],
              });
            }
          }
        }
  } else if (!allWater && !deck && barren) {
    for (let i = 0; i < 28; i++) {
      const [rx, rz] = [ox + 6 + rnd() * (CHUNK_METRES - 12), oz + 6 + rnd() * (CHUNK_METRES - 12)];
      if (i % 6 === 0) put('crater', rx, rz, 5.8 + rnd() * 4, 5.8 + rnd() * 4, { solid: false });
      else if (martian && i % 4 === 0) put('basalt-mesa', rx, rz, 4.2 + rnd() * 2.4, 3.6 + rnd() * 2);
      else put('space-rock', rx, rz, 0.8 + rnd() * 1.8, 0.8 + rnd() * 1.8);
    }
  } else if (!allWater && !deck) {
    const n = chunk.nature;
    const anywhere = (): [number, number] => [ox + rnd() * CHUNK_METRES, oz + rnd() * CHUNK_METRES];
    for (let i = 0; i < 150; i++) put('grass', ...anywhere(), 0.9, 0.5, { solid: false });
    if (n === 'mountains')
      for (let i = 0; i < 190; i++) {
        // Pines up to the tree line, sparser the higher they stand; loose stone above it.
        const [x, z] = anywhere();
        const up = upMountain(peaks, x, z);
        if (up > TREE_LINE + rnd() * 0.25) put('pine', x, z, 0.7, 0.7);
        else if (rnd() < 0.3) put('rock', x, z, 0.5 + rnd() * 1.4, 0.8);
      }
    else if (n === 'moor')
      for (let i = 0; i < 230; i++) {
        const [x, z] = anywhere();
        if (i % 9 === 0) put('rock', x, z, 0.5 + rnd(), 0.7);
        else put('flowers', x, z, 0.8, 0.7, { solid: false, accent: i % 3 ? '#a56fa8' : '#c48bb4' });
      }
    else if (n === 'marsh')
      for (let i = 0; i < 26; i++) {
        const [px, pz] = anywhere();
        const r = 1.6 + rnd() * 3;
        const turn = rnd() * 6;
        poly(
          0.0125,
          '#7fa9a0',
          Array.from({ length: 14 }, (_, k): [number, number] => {
            const a = (k / 14) * Math.PI * 2;
            const q = r * (1 + 0.12 * Math.sin(a * 2 + turn));
            return [
              Math.min(ox + CHUNK_METRES, Math.max(ox, px + Math.cos(a) * q)),
              Math.min(oz + CHUNK_METRES, Math.max(oz, pz + Math.sin(a) * q * 0.7)),
            ];
          }),
        );
        for (let k = 0; k < 5; k++) {
          const a = rnd() * Math.PI * 2;
          put('reeds', px + Math.cos(a) * r * 1.05, pz + Math.sin(a) * r * 0.75, 1.4, 0.6, { solid: false });
        }
        if (i % 3 === 0) put('dead-tree', px + r + 1.5, pz - 1, 0.7, 0.7);
        else if (i % 7 === 0) put('log', px - r - 1.4, pz + 1, 1.8, 0.4);
      }
    else if (n === 'meadow') for (let i = 0; i < 260; i++) put('flowers', ...anywhere(), 0.8, 0.7, { solid: false });
    for (let i = 0; i < (n === 'mountains' ? 0 : n === 'moor' ? 14 : 80); i++) {
      const [x, z, k] = [ox + rnd() * CHUNK_METRES, oz + rnd() * CHUNK_METRES, rnd()];
      if (k < 0.5) put('flowers', x, z, 0.8, 0.7, { solid: false });
      else if (k < 0.74) put('bush', x, z, 1.2, 0.9, { solid: false });
      else if (k < 0.88) put('rock', x, z, 0.5 + rnd(), 0.7);
      else put(k < 0.94 ? 'oak' : 'birch', x, z, 0.7, 0.7);
    }
  }
  // Nothing grows in the road or the water, or over the edge.
  const wild = new Set<string>(['bush', 'rock', 'log', 'stump', 'fern', 'flowers', 'grass', 'reeds']);
  const big = objects.filter((o) => o.kind === 'crag' || o.kind === 'cave' || o.kind === 'old-stone');
  const bare = new Set<string>(['grass', 'flowers', 'fern', 'bush']);
  const inTheWay = (o: OutdoorObject) =>
    (isTree(o) || wild.has(o.kind)) &&
    ((peaks.length > 0 && (isTree(o) || bare.has(o.kind)) && upMountain(peaks, o.x, o.z) < (isTree(o) ? TREE_LINE : 0.5)) ||
      big.some((b) => Math.abs(b.x - o.x) < b.w / 2 + (isTree(o) ? 1.2 : 0) && Math.abs(b.z - o.z) < b.d / 2 + (isTree(o) ? 1.2 : 0)) ||
      // Nor through the boards of a jetty.
      piers.some((p) => Math.abs(p.x - o.x) < p.w / 2 + 0.7 && Math.abs(p.z - o.z) < p.d / 2 + 0.7) ||
      // Each tile grows its own.
      o.x < ox ||
      o.x > ox + CHUNK_METRES ||
      o.z < oz ||
      o.z > oz + CHUNK_METRES ||
      // Street trees stand in the pavement; nothing grows in a country road.
      runs.some((r) => {
        const [along, across] = r.axis === 'x' ? [o.x, o.z] : [o.z, o.x];
        return (
          along > r.from - 0.4 &&
          along < r.to + 0.4 &&
          Math.abs(across - r.line) < (r.kind.city ? carriageWidth(r.kind) : roadWidth(r.kind)) / 2 + 0.3
        );
      }) ||
      (o.kind !== 'reeds' && inWater(water, o.x, o.z, o.kind === 'rock' ? -0.6 : 0.8)) ||
      paths.some((p) => distanceTo(p.pts, o.x, o.z) < p.half + (isTree(o) ? 1.2 : 0.5)));
  const streetNet =
    lines && lines.overhead && chunk.curated && chunk.districtId
      ? streetLines(
          chunk,
          runs,
          objects.filter((o) => !inTheWay(o)),
          doors,
          ruined,
          lines.era === 'telegraph' ? 'telegraph' : 'cable',
        )
      : null;
  const strung: OutdoorObject[] = lines
    ? [...highLines(chunk.key, lines.map, { x0: ox, z0: oz, size: CHUNK_METRES }, lines.height, lines.masts), ...(streetNet?.objects ?? [])]
    : [];
  if (pipes) strung.push(...waterStands(chunk.key, pipes.map, { x0: ox, z0: oz, size: CHUNK_METRES }, pipes.height, chunk.kit));
  if (gas) strung.push(...gasStands(chunk.key, gas.map, { x0: ox, z0: oz, size: CHUNK_METRES }, gas.height));
  const wires = strung.filter((o) => o.strung);
  const standing = strung.filter((o) => o.solid);
  /** Kept clear for the lines: nothing tall under the high ones, and nothing at all where a mast stands. */
  const cleared = (o: OutdoorObject) =>
    (isTree(o) && underLine(wires, o.x, o.z, o.kind === 'tree' && chunk.curated ? 0 : 4.5)) ||
    ((isTree(o) || wild.has(o.kind)) &&
      (standing.some((q) => Math.abs(q.x - o.x) < q.w / 2 + 0.4 && Math.abs(q.z - o.z) < q.d / 2 + 0.4) ||
        (!!chunk.works &&
          objects.some(
            (q) =>
              q.solid &&
              (isPowerProp(q.kind as PropKind) || isWaterProp(q.kind as PropKind) || isGasProp(q.kind as PropKind)) &&
              Math.abs(q.x - o.x) < q.w / 2 + 0.6 &&
              Math.abs(q.z - o.z) < q.d / 2 + 0.6,
          ))));
  const prisons = objects.filter((o) => o.kind === 'building' && o.blueprint?.archetype === 'prison');
  const inPrisonFront = (o: OutdoorObject): boolean =>
    prisons.length > 0 &&
    (o.kind === 'car' || o.kind === 'bush' || isTree(o)) &&
    prisons.some((p) => Math.abs(o.x - p.x) <= p.w / 2 + 2 && o.z >= p.z + p.d / 2 - 0.5 && o.z <= p.z + p.d / 2 + 16);
  const squares = chunk.plots.filter((p) => OPEN_AIR.has(p.kind)).map((p) => at(p.x, p.y));
  const spare = lamps === undefined ? null : sparedLamps(objects, doors, squares, lamps);
  const kept = objects.filter((o) => !inTheWay(o) && !(strung.length && cleared(o)) && !spare?.has(o) && !inPrisonFront(o));
  const aveName = chunk.roads.find((r) => r.y1 === 256 && r.y2 === 256)?.name;
  const piped =
    pipes?.net && chunk.curated && chunk.districtId
      ? streetWater(chunk.key, pipes.net, chunk.districtId, runs, [...kept, ...strung], doors, {
          cx: chunk.cx,
          cy: chunk.cy,
          ...(aveName ? { aveName } : {}),
          ...streetsOver(chunk),
          ...(chunk.kit ? { kitId: chunk.kit } : {}),
        })
      : null;
  if (piped) {
    kept.push(...piped.objects);
    ground.push(...piped.ground);
    if (piped.door) doors.push(piped.door);
  }
  kept.push(...streetSigns(chunk, junctions, kept, doors));
  const gassed =
    gas?.net && chunk.curated && chunk.districtId
      ? streetGas(chunk.key, gas.net, chunk.districtId, runs, [...kept, ...strung], doors, gas.era)
      : null;
  if (gassed) kept.push(...gassed.objects);
  const paved = chunk.landmarks.flatMap((l) => {
    const [x, z] = at(l.x, l.y);
    const [w, d] = [(l.w ?? 0) * U, (l.h ?? 0) * U];
    if (l.kind === 'paving' && l.what !== 'earth') return [{ x, z, w, d }];
    // The two walks across a park.
    return l.kind === 'park' ? [{ x, z, w: 5.4, d }, { x, z: z - d * 0.05, w, d: 5.4 }] : []; // prettier-ignore
  });
  if (patch) {
    for (const o of kept) o.y = patch.at(o.x, o.z);
    for (const ch of chimneys) ch.y += patch.at(ch.x, ch.z);
  }
  kept.push(...strung);
  if (!deck && !later && !offworld) for (const p of ground) if (growing(p.c)) p.turf = true;
  // What a wild flower is depends on where it stands.
  const woods = chunk.landmarks
    .filter((l) => l.kind === 'forest')
    .map((l) => ({ c: at(l.x, l.y), rx: ((l.w ?? 200) * U) / 2, rz: ((l.h ?? 200) * U) / 2 }));
  if (!later && !offworld)
    for (const o of kept)
      if (o.kind === 'flowers' || o.kind === 'bush')
        o.habitat = woods.some((f) => Math.hypot((o.x - f.c[0]) / f.rx, (o.z - f.c[1]) / f.rz) < 1) ? 'wood' : habitatOf(chunk);
  const dips =
    deck || allWater || barren
      ? { puddles: [], drains: [] }
      : findPuddles({
          seed: chunk.seed,
          runs: runs.map((r) => ({ ...r, half: carriageWidth(r.kind) / 2, drained: !!r.kind.city && !old && !ruined })),
          origin: { x: ox, z: oz, size: CHUNK_METRES },
          height: (x, z) => patch?.at(x, z) ?? 0,
          free: (x, z, r) =>
            !inWater(water, x, z, r + 0.4) &&
            !bridges.some((b) => Math.abs(b.x - x) < b.half + r && inWater(water, x, z, 6)) &&
            !kept.some(
              (o) =>
                (o.solid || o.kind === 'building') &&
                !isTree(o) &&
                o.kind !== 'car' &&
                Math.abs(o.x - x) < o.w / 2 + r &&
                Math.abs(o.z - z) < o.d / 2 + r,
            ),
        });
  for (const g of dips.drains)
    ground.push(slab(g.x, g.z, g.along === 'x' ? 0.7 : 0.4, g.along === 'x' ? 0.4 : 0.7, 0.026, '#4a4d52'), ...[-0.2, 0, 0.2].map((k) => slab(g.x + (g.along === 'x' ? k : 0), g.z + (g.along === 'x' ? 0 : k), g.along === 'x' ? 0.08 : 0.3, g.along === 'x' ? 0.3 : 0.08, 0.028, '#17181b'))); // prettier-ignore
  // Downpipe splash puddles fill during moderate-to-heavy rain (never in dry weather).
  if (!old && !deck && !allWater && !later) {
    let dn = 0;
    for (const o of kept) {
      if (o.kind !== 'building' || !o.placeId || dn >= 16) continue;
      const dx = o.x + o.w / 2 - 0.14;
      const dz = o.z + o.d / 2 + 0.36;
      dips.puddles.push({ n: 5100 + dn++, x: dx, z: dz, r: 0.48, long: 1.25, dir: 0, from: 0.42 });
    }
  }
  // East-west era railway corridor + station depot placed strictly clear of roads/avenues and existing buildings.
  let depotSolids: WorldAABB[] = [];
  const railEra = chunk.curated && !allWater && !deck && !chunk.field ? railEraForKit(chunk.kit, techAge) : null;
  const depotZ = oz + RAIL_CORRIDOR_Z_OFFSET - RAIL_DEPOT_SETBACK;
  const railRoadHit = (px: number, pz: number, hw: number, hd: number) =>
    runs.some((r) => {
      const [along, across] = r.axis === 'x' ? [px, pz] : [pz, px];
      const padAlong = r.axis === 'x' ? hw : hd;
      const padAcross = r.axis === 'x' ? hd : hw;
      return along > r.from - padAlong && along < r.to + padAlong && Math.abs(across - r.line) < roadWidth(r.kind) / 2 + padAcross;
    });
  const depotCandidates = [ox + 62, ox + 130, ox + 46, ox + 146, ox + 30, ox + 162];
  const depotX =
    depotCandidates.find(
      (dx) =>
        !railRoadHit(dx, depotZ, 5.8, 3.0) &&
        !kept.some((o) => (o.solid || o.kind === 'building') && Math.abs(o.x - dx) < o.w / 2 + 5.8 && Math.abs(o.z - depotZ) < o.d / 2 + 3.0),
    ) ?? ox + 62;
  const depotLabel = `${railEra === 'solarpunk' ? 'Solar Rail' : railEra === 'arcane' ? 'Ley-Rail' : railEra === 'steampunk' ? 'Steam Arcade' : railEra === 'vintage' ? 'Vintage Rail' : 'Railway'} Depot`;
  const railCorridor = railEra ? { era: railEra, ox, z: oz + RAIL_CORRIDOR_Z_OFFSET, depotX, depotZ, label: depotLabel } : undefined;
  if (railEra && railCorridor) {
    ground.push(...buildRailTrackSlabs(ox, oz, railEra));
    const depotId = `${chunk.key}:rail-depot`;
    const depotKit = chunk.kit ?? 'modern';
    const bp = blueprintFor({
      id: depotId,
      category: 'civic',
      placeKind: 'depot',
      archetype: 'rail-depot',
      kit: depotKit,
      w: 11.2,
      d: 5.4,
      storeys: 1,
      front: 'south',
      ...scaleFields(),
    });
    const far = buildFarHull(bp);
    const midBase = buildMidFacade(bp, { named: true });
    // Reuse rail-props.ts era platform apron, waiting benches & station lantern/solar/arcane trim.
    const apron = buildRailDepotCanopyAccents(railEra, bp.footprint.w, bp.footprint.d);
    const midParts = [...midBase, ...apron];
    const depotWalls = perimeterWallSolids(bp, railCorridor.depotX, railCorridor.depotZ, 0);
    depotSolids = depotWalls;
    kept.push({
      id: depotId,
      kind: 'building',
      x: railCorridor.depotX,
      y: 0,
      z: railCorridor.depotZ,
      w: bp.footprint.w,
      d: bp.footprint.d,
      h: Math.max(
        midParts.reduce((m, p) => Math.max(m, p.y + p.h), 0),
        bp.storeys * bp.storeyH + 0.5,
      ),
      parts: midParts,
      solid: false,
      houseFall: 0,
      blueprint: bp,
      label: depotLabel,
      lod: {
        far: [...far, apron[0]!],
        mid: midParts,
        nearBuilder: () => [...buildNearModularShell(bp, { placeId: depotId, label: depotLabel }), ...apron],
        interiorBuilder: (() => {
          let cached: ModularInteriorResult | null = null;
          return () => (cached ??= buildModularInterior(bp, railCorridor.depotX, railCorridor.depotZ, 0));
        })(),
      },
    });
  }
  const transitMode = transitModeForKit(chunk.kit, techAge);
  const transitStops: TransitStop[] = chunk.curated
    ? buildTransitStopsForMapChunk(chunk, transitMode, chunk.title).filter((st) => {
        if (inWater(water, st.x, st.z, 2.0)) return false;
        return !kept.some((o) => o.kind === 'building' && Math.abs(o.x - st.x) < o.w / 2 + 2.2 && Math.abs(o.z - st.z) < o.d / 2 + 1.8);
      })
    : [];
  for (const st of transitStops) {
    const parts = turnParts(buildTransitStopParts(st.mode), st.yaw);
    kept.push({
      id: st.id,
      kind: 'bench',
      x: st.x,
      y: 0,
      z: st.z,
      w: 3.4,
      d: 1.9,
      h: 2.7,
      parts,
      solid: true,
      label: `${st.label} (${st.route})`,
    });
  }
  // Wave 5 Slice 5A: Deterministic era-matched organic civic plaza / market square / greenway clearing
  // placed strictly clear of buildings, road carriageways, water, and rail corridors.
  if (chunk.curated && !allWater && !deck && !offworld) {
    const kitId = chunk.kit ?? 'modern';
    const pw = kitId === 'primitive' ? 11 : 12;
    const pd = kitId === 'primitive' ? 10 : 10;
    const plazaCandidates: [number, number][] = [
      [ox + 96, oz + 122],
      [ox + 44, oz + 122],
      [ox + 148, oz + 122],
      [ox + 96, oz + 68],
      [ox + 148, oz + 68],
    ];
    const plazaFree = (px: number, pz: number) => {
      if (inWater(water, px, pz, Math.max(pw, pd) / 2 + 1.5)) return false;
      if (railCorridor && Math.abs(pz - railCorridor.z) < pd / 2 + 4.5) return false;
      if (
        runs.some((r) => {
          const [along, across] = r.axis === 'x' ? [px, pz] : [pz, px];
          const [halfAlong, halfAcross] = r.axis === 'x' ? [pw / 2, pd / 2] : [pd / 2, pw / 2];
          return along > r.from - halfAlong && along < r.to + halfAlong && Math.abs(across - r.line) < roadWidth(r.kind) / 2 + halfAcross + 0.6;
        })
      ) {
        return false;
      }
      return !kept.some(
        (o) =>
          (o.kind === 'building' || o.kind === 'bench' || o.kind === 'well' || o.kind === 'market-cross' || isWaterProp(o.kind as PropKind)) &&
          Math.abs(o.x - px) < o.w / 2 + pw / 2 + 1.0 &&
          Math.abs(o.z - pz) < o.d / 2 + pd / 2 + 1.0,
      );
    };
    const chosen = plazaCandidates.find(([px, pz]) => plazaFree(px, pz));
    if (chosen) {
      const [px, pz] = chosen;
      paved.push({ x: px, z: pz, w: pw, d: pd });
      const surfColor =
        kitId === 'primitive'
          ? '#a8906b'
          : kitId === 'medieval' || kitId === 'fey'
            ? '#a89e8e'
            : kitId === 'industrial' || kitId === 'steampunk'
              ? '#7a7268'
              : kitId === 'solarpunk'
                ? '#c8d6c4'
                : kitId === 'arcane'
                  ? '#cdc6d6'
                  : kitId === 'ruined'
                    ? '#837b73'
                    : '#cfc6ba';
      const borderColor = kitId === 'solarpunk' ? '#4d8c4a' : kitId === 'arcane' ? '#ca8a04' : kitId === 'primitive' ? '#7a6346' : '#8c867c';
      ground.push(slab(px, pz, pw, pd, 0.015, surfColor));
      ground.push(slab(px, pz, pw + 0.7, pd + 0.7, 0.011, borderColor));
      // Remove only flora that happened to land inside the plaza footprint; preserve curated landmarks and water props.
      for (let i = kept.length - 1; i >= 0; i--) {
        const o = kept[i]!;
        if (
          (isTree(o) || o.kind === 'bush' || o.kind === 'grass' || o.kind === 'flowers') &&
          Math.abs(o.x - px) < pw / 2 + 0.6 &&
          Math.abs(o.z - pz) < pd / 2 + 0.6
        ) {
          kept.splice(i, 1);
        }
      }
      // Era-matched plaza centerpiece
      const centerParts: PropPart[] =
        kitId === 'primitive'
          ? [cyl(0, 0, 0, 0.9, 0.28, '#6e6459', 0.9), cyl(0, 0.28, 0, 0.55, 0.45, '#f97316', 0.25, true)]
          : kitId === 'arcane'
            ? [cyl(0, 0, 0, 1.0, 0.4, '#d9d4c7', 0.9), cyl(0, 0.4, 0, 0.42, 2.2, '#38bdf8', 0.2, true)]
            : kitId === 'solarpunk'
              ? [cyl(0, 0, 0, 1.35, 0.36, '#92623a', 1), box(0, 0.36, 0, 2.6, 0.14, 2.6, '#2d7a42'), box(0, 2.4, 0, 2.9, 0.14, 2.9, '#1e3a5f')]
              : kitId === 'medieval' || kitId === 'fey'
                ? [cyl(0, 0, 0, 0.95, 0.85, '#8c8376', 0.95), cyl(0, 0.85, 0, 0.72, 0.18, '#38bdf8', 1)]
                : kitId === 'industrial' || kitId === 'steampunk'
                  ? [
                      box(0, 0, 0, 1.8, 0.55, 1.8, '#5c5349'),
                      cyl(0, 0.55, 0, 0.22, 2.1, '#27272a', 0.75),
                      cyl(0, 2.65, 0, 0.3, 0.38, '#fde68a', 0.9, true),
                    ]
                  : [cyl(0, 0, 0, 1.45, 0.42, '#94a3b8', 1), cyl(0, 0.42, 0, 1.15, 0.2, '#38bdf8', 1), cyl(0, 0.42, 0, 0.28, 1.35, '#cbd5e1', 0.7)];
      kept.push({
        id: `${chunk.key}:civic-plaza`,
        kind: 'bench',
        x: px,
        y: 0,
        z: pz,
        w: 2.2,
        d: 2.2,
        h: 2.6,
        parts: centerParts,
        solid: true,
        label:
          kitId === 'primitive'
            ? 'Hearth Clearing'
            : kitId === 'medieval' || kitId === 'fey'
              ? 'Market Well'
              : kitId === 'industrial' || kitId === 'steampunk'
                ? 'Loading Yard Lantern'
                : kitId === 'solarpunk'
                  ? 'Solar Commons Arbor'
                  : kitId === 'arcane'
                    ? 'Ley-Crystal Obelisk'
                    : 'Civic Plaza Fountain',
      });
    }
  }
  if (alien || fey) for (const p of ground) p.c = otherGround(p.c, chunk.land);

  return {
    key: chunk.key,
    cx: chunk.cx,
    cy: chunk.cy,
    title: chunk.title,
    ...(chunk.districtId ? { district: chunk.districtId } : {}),
    ...(chunk.works ? { works: chunk.works } : {}),
    ...(piped ? { under: piped.under } : {}),
    town: chunk.curated,
    ...(railCorridor ? { railCorridor } : {}),
    ...(transitStops.length ? { transitStops } : {}),
    ...(old ? { old: chunk.landmarks.some((l) => l.what === 'earth') ? ('walls' as const) : ('open' as const) } : {}),
    ground,
    objects: kept,
    doors,
    water,
    piers,
    moorings,
    sunken,
    bridges,
    deck,
    fields,
    puddles: dips.puddles,
    onWay: (px, pz, m) =>
      runs.some((r) => {
        const [along, across] = r.axis === 'x' ? [px, pz] : [pz, px];
        return along > r.from - m && along < r.to + m && Math.abs(across - r.line) < roadWidth(r.kind) / 2 + m;
      }) ||
      paths.some((p) => distanceTo(p.pts, px, pz) < p.half + m) ||
      paved.some((q) => Math.abs(q.x - px) < q.w / 2 + m && Math.abs(q.z - pz) < q.d / 2 + m) ||
      fields.some((q) => Math.abs(q.x - px) < q.w / 2 + m && Math.abs(q.z - pz) < q.d / 2 + m),
    wayAt: (px, pz) => {
      const on = (width: (kind: RoadKind) => number) =>
        runs.some((r) => {
          const [along, across] = r.axis === 'x' ? [px, pz] : [pz, px];
          return along > r.from && along < r.to && Math.abs(across - r.line) < width(r.kind) / 2;
        });
      if (on(carriageWidth)) return 'road';
      if (on(roadWidth)) return 'pavement';
      const path =
        paths.some((p) => distanceTo(p.pts, px, pz) < p.half) || paved.some((q) => Math.abs(q.x - px) < q.w / 2 && Math.abs(q.z - pz) < q.d / 2);
      return path ? 'path' : null;
    },
    wild: barren
      ? []
      : alien || fey
        ? (chunk.land?.wild ?? ['flitter', 'skitter', 'drift'])
        : [old ? 'sparrow' : chunk.curated ? 'pigeon' : 'crow', 'squirrel'],
    land: patch && { patch, ground },
    ...(chimneys.length ? { chimneys } : {}),
    ...(streetNet?.poles.length ? { poles: streetNet.poles } : {}),
    ...(streetNet?.wireSpans.length ? { wireSpans: streetNet.wireSpans } : {}),
    ...(gassed?.valves.length ? { gasValves: gassed.valves } : {}),
    ...(surfaceLandmarks.length ? { surfaceLandmarks } : {}),
    ...(isruStations.length ? { isruStations } : {}),
    solids: kept
      .filter((o) => o.solid)
      .flatMap((o) => {
        // A tree or lamp blocks at its trunk, not its crown.
        // A crag's corners are cut off, so its box is a little smaller than it is wide.
        const cut = o.kind === 'crag' ? 0.86 : 1;
        const w = isTree(o) ? 0.4 : o.kind === 'street-lamp' || o.kind === 'signpost' ? 0.25 : o.w * cut;
        const d = isTree(o) ? 0.4 : o.kind === 'street-lamp' || o.kind === 'signpost' ? 0.25 : o.d * cut;
        const gable = o.kind === 'building' ? o.parts.find((q) => q.s === 'gable' && q.w > o.w * 0.8) : undefined;
        const built = o.kind === 'building' && !gable ? massesOf(o) : [];
        if (built.length) return built;
        return {
          minX: o.x - w / 2,
          maxX: o.x + w / 2,
          minZ: o.z - d / 2,
          maxZ: o.z + d / 2,
          heightM: o.h,
          baseM: o.y,
          ...(o.kind === 'car' ? { wheels: true as const } : {}),
          ...(gable ? { roof: { from: gable.y, rise: gable.h, across: !!gable.across } } : {}),
        };
      })
      .concat(modularSolids, depotSolids),
  };
}

/**
 * What of a building is in the way, and how high each piece of it reaches: its walls and wings, and what stands on
 * them, so that a roof can be stood on where it is drawn. Signs, awnings and steps don't count.
 */
function massesOf(o: OutdoorObject): WorldAABB[] {
  const out: (WorldAABB & { top: number })[] = [];
  for (const p of [...o.parts].sort((a, b) => a.y - b.y)) {
    const least = Math.min(p.w, p.d);
    // A spire is only as wide as its middle.
    const wide = p.s === 'cyl' && (p.taper ?? 1) < 0.5 ? 0.6 : 1;
    const mass = { minX: p.x - (p.w * wide) / 2, maxX: p.x + (p.w * wide) / 2, minZ: p.z - (p.d * wide) / 2, maxZ: p.z + (p.d * wide) / 2 };
    const top = p.y + p.h;
    if (p.y > 1.2) {
      const under = out.find((b) => p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ && Math.abs(b.top - p.y) < 0.45);
      if (!under || least < 0.3 || p.s === 'poly') continue;
      for (const side of ['minX', 'minZ'] as const) mass[side] = Math.max(mass[side], under[side]);
      for (const side of ['maxX', 'maxZ'] as const) mass[side] = Math.min(mass[side], under[side]);
    } else if (least < 0.9 || top < 2) continue;
    out.push({ ...mass, top, heightM: top, ...(p.s === 'gable' ? { roof: { from: p.y, rise: p.h, across: !!p.across } } : {}) });
  }
  return out.map(({ top: _, ...b }) => ({ ...b, minX: b.minX + o.x, maxX: b.maxX + o.x, minZ: b.minZ + o.z, maxZ: b.maxZ + o.z, baseM: o.y }));
}

function inWater(water: OutdoorChunk['water'], x: number, z: number, radius: number): boolean {
  if (water.all) return true;
  if (water.river) {
    const line = lineAt(water.river, x);
    if (line !== null && Math.abs(z - line) < RIVER_HALF_WIDTH + radius) return true;
  }
  if (water.sea) {
    const line = lineAt(water.sea, x);
    if (line !== null && z > line - radius) return true;
  }
  for (const lake of water.lakes) if (distanceTo(lake, x, z, true) < radius) return true;
  return false;
}

/** What feet can step up onto without a jump, and how tall a clear standing gap must be. */
const STEP_UP = 0.42;
const HEADROOM = 1.72;
const bottomOf = (b: WorldAABB, x: number, z: number, ground: number): number => {
  const base = b.baseM ?? ground;
  if (!b.ramp) return base;
  return Math.max(base, topOf(b, x, z, ground) - 0.35);
};
/** How high the top of something is over a point (clamped to its footprint). */
function topOf(b: WorldAABB, x: number, z: number, ground: number): number {
  const base = b.baseM ?? ground;
  const cx = Math.max(b.minX, Math.min(b.maxX, x));
  const cz = Math.max(b.minZ, Math.min(b.maxZ, z));
  if (b.ramp) {
    const t =
      b.ramp.to === 'n'
        ? (b.maxZ - cz) / (b.maxZ - b.minZ || 1)
        : b.ramp.to === 's'
          ? (cz - b.minZ) / (b.maxZ - b.minZ || 1)
          : b.ramp.to === 'e'
            ? (cx - b.minX) / (b.maxX - b.minX || 1)
            : (b.maxX - cx) / (b.maxX - b.minX || 1);
    return base + b.ramp.low + (b.ramp.high - b.ramp.low) * Math.max(0, Math.min(1, t));
  }
  if (!b.roof) return base + (b.heightM ?? 1.7);
  const [at, lo, hi] = b.roof.across ? [cx, b.minX, b.maxX] : [cz, b.minZ, b.maxZ];
  const out = Math.min(1, Math.abs(at - (lo + hi) / 2) / ((hi - lo) / 2 || 1));
  return base + b.roof.from + b.roof.rise * (1 - out);
}

interface IndexedBuilding {
  o: OutdoorObject;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
interface ChunkSpatialIndex {
  solids: SpatialGrid<WorldAABB>;
  modularBuildings: SpatialGrid<IndexedBuilding>;
}

/** Keeps the chunks near the player built, and answers what is solid there. */
/** The room somebody is in, and the building it belongs to: one in town, or a house that was built. */
export interface BuildingHere {
  obj?: OutdoorObject;
  furnished?: HouseFurnished;
  room: HouseRoomZone;
  rooms: readonly HouseRoomZone[];
}

export class OpenWorld implements ChunkStreamer {
  readonly chunkSizeM = CHUNK_METRES;
  private readonly chunks = new Map<string, OutdoorChunk>();
  /** The same, with every tree that has ever stood there. */
  private readonly whole = new Map<string, OutdoorChunk>();
  private readonly spatial = new WeakMap<OutdoorChunk, ChunkSpatialIndex>();
  private timber: ReturnType<typeof cutTrees> | null = null;
  private gathered: ReturnType<typeof picked> | null = null;
  private broken: ReturnType<typeof brokenThings> | null = null;
  private electric: unknown[] = [];
  private houses: unknown = null;
  private homes = '';
  private missionRef: unknown = undefined;
  /** What the houses people build look like on each tile. */
  private readonly sites = new Map<string, string>();
  /** Exterior house doors currently swung open (`${houseId}:${frameId}` or `${buildingId}:door:${idx}`). */
  private readonly openedDoors = new Set<string>();
  /** Exterior doors explicitly latched closed (overrides proximity auto-open until toggled). */
  private readonly closedDoors = new Set<string>();
  /** Modular houses the player is currently standing inside (used by `medium` interior detail mode). */
  private readonly insideHouses = new Set<string>();
  /** Optional explicit override for graphics interior detail mode (defaults to global `display.ts` setting). */
  private interiorModeOverride: InteriorDetail | null = null;
  private lastInteriorMode: InteriorDetail = getInteriorDetail();
  /** A tree is on its way down: nothing is broken before it lands. Whoever shows it falling clears this. */
  waits = false;
  private covered = new Set<string>();
  private layout: TownLayout | null = null;
  private look: Look | null = null;
  private scaleFlagRef: unknown = undefined;
  private scaleModeRef: string = 'standard';
  private scaleSeen = false;
  version = 0;
  private id: string | null = null;
  /** Parked cars and the like, kept up to date by whoever moves them. */
  parked: readonly WorldAABB[] = [];
  /** Boats lying in the water, likewise. */
  afloat: readonly WorldAABB[] = [];
  /** Cars driving past, likewise. */
  traffic: readonly WorldAABB[] = [];
  /** And what has been pushed and still moves. */
  rolling: readonly WorldAABB[] = [];
  /** While one vehicle looks where it can go, the others don't count: it finds those by their real shape. */
  private wheelsAside = false;
  besidesWheels<T>(look: () => T): T {
    const was = this.wheelsAside;
    this.wheelsAside = true;
    try {
      return look();
    } finally {
      this.wheelsAside = was;
    }
  }
  /** Cars that were parked along the street until somebody pushed them, by where they stood. */
  private away: ReadonlySet<string> = new Set();
  setAway(ids: ReadonlySet<string>): void {
    const other = [...new Set([...ids, ...this.away])].filter((id) => ids.has(id) !== this.away.has(id));
    this.away = ids;
    const tiles = new Set(
      other.map((id) => id.split(':').map((v) => Math.floor(Number(v) / 10 / CHUNK_METRES)) as [number, number]).map(([x, z]) => this.key(x, z)),
    );
    for (const key of tiles) {
      const [c, now] = [this.whole.get(key), this.chunks.get(key)];
      if (!c || !now) continue;
      if (other.some((id) => !ids.has(id))) this.chunks.set(key, this.asCut(c));
      else {
        // Nothing but a car or two gone: the rest of it stays as it was built.
        now.still ??= {};
        this.chunks.set(key, { ...now, ...this.withoutPushed(now) });
      }
    }
  }
  /** Things and walls of a tile, less the cars that have been pushed away from there. */
  private withoutPushed({ objects, solids }: OutdoorChunk): Pick<OutdoorChunk, 'objects' | 'solids'> {
    const pushed = this.away.size ? objects.filter((o) => o.kind === 'car' && this.away.has(spotId(o.x, o.z))) : [];
    if (!pushed.length) return { objects, solids };
    const under = (b: WorldAABB) => pushed.some((o) => Math.hypot((b.minX + b.maxX) / 2 - o.x, (b.minZ + b.maxZ) / 2 - o.z) < 0.01);
    return { objects: objects.filter((o) => !pushed.includes(o)), solids: solids.filter((b) => !b.wheels || !under(b)) };
  }
  private readonly lots = new WeakMap<OutdoorChunk, readonly OutdoorObject[]>();
  /** The cars parked along the streets near a point, by nobody in particular. */
  parkedCars(x: number, z: number, rangeM: number): OutdoorObject[] {
    const out: OutdoorObject[] = [];
    this.forEachChunkNear(x, z, rangeM, (c) => {
      let all = this.lots.get(c);
      // A wreck stays where it is.
      if (!all) this.lots.set(c, (all = c.objects.filter((o) => o.kind === 'car' && o.solid && !o.id.includes('!'))));
      for (const o of all) if (Math.abs(o.x - x) < rangeM && Math.abs(o.z - z) < rangeM) out.push(o);
    });
    return out;
  }
  /** One that has been pushed away, as it was. */
  carFrom(id: string): OutdoorObject | null {
    const [x, z] = id.split(':').map((v) => Number(v) / 10) as [number, number];
    const c = this.whole.get(this.key(Math.floor(x / CHUNK_METRES), Math.floor(z / CHUNK_METRES)));
    return c?.objects.find((o) => o.kind === 'car' && spotId(o.x, o.z) === id) ?? null;
  }

  constructor(
    private readonly world: World,
    private readonly plants: readonly WildPlant[] = WILD_PLANTS,
    private readonly houseBook: Book = usualBook,
    private readonly scaleTraditions: readonly ScaleTraditionDef[] = BUILTIN_SCALE_TRADITIONS,
  ) {}

  /** Resolve the founding scale tradition for a district or specific building in this world. */
  traditionFor(districtId?: string, placeId?: string): ScaleTraditionDef {
    if (placeId) return resolveBuildingTraditionForWorld(this.world, placeId, districtId, this.scaleTraditions);
    if (districtId) return resolveDistrictTraditionForWorld(this.world, districtId, this.scaleTraditions);
    const mode = worldScaleModeFromWorld(this.world);
    return this.scaleTraditions.find((t) => t.id === mode) ?? BUILTIN_SCALE_TRADITIONS[0]!;
  }

  /** Return non-standard `ArchitectureMetrics` at a world position, or null when `'standard'`. */
  architectureAt(x: number, z: number, y?: number): ArchitectureMetrics | null {
    if (y !== undefined) {
      const b = this.buildingAt(x, z, y);
      const bpArch = b?.obj?.blueprint?.architecture;
      if (bpArch) return bpArch;
    }
    const cx = Math.floor(x / CHUNK_METRES);
    const cy = Math.floor(z / CHUNK_METRES);
    const dist = this.chunks.get(this.key(cx, cy))?.district ?? worldMapChunkDb.getChunk(this.world, cx, cy).districtId;
    const trad = this.traditionFor(dist);
    return isStandardTradition(trad) ? null : architectureForTradition(trad);
  }

  /** The same for everyone who has exactly this town, so people only meet where their streets agree. */
  get townId(): string {
    this.refresh();
    this.id ??= hashText(
      JSON.stringify(
        worldMapChunkDb.curatedChunks(this.world).map((c) => [c.cx, c.cy, c.plots.map((p) => [p.placeId, p.x, p.y, p.w, p.h]), c.infill]),
      ),
    ).toString(36);
    return this.id;
  }

  /** Rebuild the streets if the town has changed since they were built. Returns whether it had. */
  refresh(): boolean {
    const look = lookOf(this.world);
    if (lookKey(look) !== lookKey(this.look)) {
      // Another season: the same streets in other colours.
      this.look = look;
      this.forget();
      this.version++;
    }
    if (this.world.flags.mains !== this.lampsMainsRef || this.lampsCounted === null) {
      this.lampsMainsRef = this.world.flags.mains;
      const counted = JSON.stringify(Object.values(mainsOf(this.world).lamps ?? {}).map((l) => l.most));
      if (counted !== this.lampsCounted) {
        // The streets of a town have as many lamps as it says.
        if (this.lampsCounted !== null) {
          this.forget();
          this.version++;
        }
        this.lampsCounted = counted;
      }
    }
    const scaleModeNow = worldScaleModeFromWorld(this.world);
    const scaleFlagNow = this.world.flags[SCALE_TRADITIONS_FLAG];
    if (!this.scaleSeen) {
      this.scaleSeen = true;
      this.scaleModeRef = scaleModeNow;
      this.scaleFlagRef = scaleFlagNow;
    } else if (scaleModeNow !== this.scaleModeRef || scaleFlagNow !== this.scaleFlagRef) {
      this.scaleModeRef = scaleModeNow;
      this.scaleFlagRef = scaleFlagNow;
      this.forget();
      this.version++;
    }
    this.clearTrees();
    this.checkHouses();
    this.checkPower();
    const layout = worldMapChunkDb.layout(this.world);
    if (layout === this.layout) return false;
    this.layout = layout;
    this.id = null;
    this.forget();
    this.version++;
    return true;
  }
  private forget(): void {
    this.looks.clear();
    this.sites.clear();
    this.chunks.clear();
    this.whole.clear();
  }

  /** Somebody has cut a tree down, or one has grown back: only the land it stands on is another. */
  private clearTrees(): void {
    const now = cutTrees(this.world);
    const [was, wasBroken, wasPicked] = [this.timber, this.broken, this.gathered];
    const gathered = picked(this.world);
    if (was && now !== was && Object.values(now).some((t) => justFell(t, was[t.id]?.stage))) this.waits = true;
    const broken = this.waits ? (wasBroken ?? {}) : brokenThings(this.world);
    // Half a day on, somebody has covered the hole.
    const covered = new Set(Object.values(broken).filter((b) => this.world.time - b.at > 720).map((b) => b.id)); // prettier-ignore
    const sheeted = Object.keys(broken).filter((id) => covered.has(id) !== this.covered.has(id));
    if (now === was && broken === wasBroken && gathered === wasPicked && !sheeted.length) return;
    this.gathered = gathered;
    this.covered = covered;
    this.timber = now;
    this.broken = broken;
    const ids = Object.keys({ ...now, ...was }).filter((id) => !!now[id] !== !!was?.[id]);
    const hurt = Object.keys({ ...broken, ...wasBroken }).filter((id) => broken[id]?.at !== wasBroken?.[id]?.at);
    const taken = Object.keys({ ...gathered, ...wasPicked }).filter((id) => gathered[id]?.at !== wasPicked?.[id]?.at);
    for (const id of new Set([...ids, ...hurt, ...sheeted, ...taken])) {
      const [x, z] = id.split(':').map((v) => Number(v) / 10) as [number, number];
      const key = this.key(Math.floor(x / CHUNK_METRES), Math.floor(z / CHUNK_METRES));
      const c = this.whole.get(key);
      if (c) this.chunks.set(key, this.asCut(c));
    }
  }
  /** A house has gone up a little further, been furnished, changed interior mode, or been moved into: only its tile changes. */
  private checkHouses(): void {
    const now = housesOf(this.world);
    const homes = Object.keys(now).length ? Object.values(this.world.characters).map((c) => c.homeId).join() : ''; // prettier-ignore
    const furn = this.world.flags.furniture;
    const furnRoom = this.world.flags.furnitureRooms;
    const designs = Object.values(ownedDesigns(this.world)).map((o) => designStamp(o.design)).join(); // prettier-ignore
    const mission = this.world.flags.spaceMission;
    const mode = this.getInteriorMode();
    const keyNow = `${homes}|${mode}|${Object.keys(now).length ? `${JSON.stringify(furn ?? {})}|${JSON.stringify(furnRoom ?? {})}|${designs}|${allLayoutsStamp(this.world)}` : ''}|${mission ? JSON.stringify(mission) : ''}`;
    if (now === this.houses && keyNow === this.homes && mission === this.missionRef) return;
    const missionChanged = mission !== this.missionRef;
    [this.houses, this.homes, this.missionRef] = [now, keyNow, mission];
    this.lastInteriorMode = mode;
    for (const [key, c] of this.whole) {
      const look = houseLook(this.world, c.cx, c.cy, mode);
      const hasStaticLaunch = missionChanged && c.doors.some((d) => this.world.places[d.placeId]?.tags.includes('launch-site'));
      if (look === (this.sites.get(key) ?? '') && !hasStaticLaunch) continue;
      this.sites.set(key, look);
      this.wetness++;
      if (this.chunks.has(key)) this.chunks.set(key, this.asCut(c));
    }
  }
  getInteriorMode(): InteriorDetail {
    return this.interiorModeOverride ?? getInteriorDetail();
  }
  setInteriorMode(mode: InteriorDetail | null): boolean {
    const prev = this.getInteriorMode();
    this.interiorModeOverride = mode;
    const next = this.getInteriorMode();
    if (prev === next && next === this.lastInteriorMode) return false;
    this.lastInteriorMode = next;
    for (const [ck, c] of this.whole) {
      if (!this.chunks.has(ck)) continue;
      if (houseLook(this.world, c.cx, c.cy, next) !== (this.sites.get(ck) ?? '')) {
        this.sites.set(ck, houseLook(this.world, c.cx, c.cy, next));
        this.chunks.set(ck, this.asCut(c));
      }
    }
    this.version++;
    return true;
  }
  setInsideHouse(houseId: string | null): boolean {
    const had = houseId ? this.insideHouses.has(houseId) : this.insideHouses.size === 0;
    if (houseId && had && this.insideHouses.size === 1) return false;
    if (!houseId && had) return false;
    const prev = [...this.insideHouses];
    this.insideHouses.clear();
    if (houseId) this.insideHouses.add(houseId);
    if (this.getInteriorMode() !== 'medium') return false;
    const changedIds = new Set([...prev, ...(houseId ? [houseId] : [])]);
    for (const [ck, c] of this.whole) {
      if (!this.chunks.has(ck)) continue;
      const hit = Object.values(housesOf(this.world)).some(
        (h) => changedIds.has(h.id) && Math.floor(houseBox(h).cx / CHUNK_METRES) === c.cx && Math.floor(houseBox(h).cz / CHUNK_METRES) === c.cy,
      );
      if (hit) this.chunks.set(ck, this.asCut(c));
    }
    return true;
  }
  underRoof(x: number, z: number): boolean {
    for (const c of this.near(x, z, 24)) for (const r of this.roofsOf(c)) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true;
    return false;
  }
  /** What keeps the rain off on a piece of land, listed once: every drop asks. */
  private roofsOf(c: OutdoorChunk): readonly { x0: number; x1: number; z0: number; z1: number }[] {
    let roofs = this.roofs.get(c);
    if (!roofs) {
      const rooms = (c.houseRooms ?? []).map((r) => ({ x0: r.minX - 0.12, x1: r.maxX + 0.12, z0: r.minZ - 0.12, z1: r.maxZ + 0.12 }));
      const houses = c.objects.filter((o) => o.kind === 'building');
      roofs = [
        ...houses.map((o) => ({ x0: o.x - o.w / 2 - 0.18, x1: o.x + o.w / 2 + 0.18, z0: o.z - o.d / 2 - 0.18, z1: o.z + o.d / 2 + 0.18 })),
        ...rooms,
      ];
      this.roofs.set(c, roofs);
    }
    return roofs;
  }
  private readonly roofs = new WeakMap<OutdoorChunk, { x0: number; x1: number; z0: number; z1: number }[]>();
  private spatialOf(c: OutdoorChunk): ChunkSpatialIndex {
    let idx = this.spatial.get(c);
    if (!idx) {
      const modular: IndexedBuilding[] = [];
      for (let i = 0; i < c.objects.length; i++) {
        const o = c.objects[i]!;
        if (o.kind !== 'building' || !o.lod?.interiorBuilder) continue;
        modular.push({
          o,
          minX: o.x - o.w / 2,
          maxX: o.x + o.w / 2,
          minZ: o.z - o.d / 2,
          maxZ: o.z + o.d / 2,
        });
      }
      idx = {
        solids: new SpatialGrid(c.solids, 16),
        modularBuildings: new SpatialGrid(modular, 16),
      };
      this.spatial.set(c, idx);
    }
    return idx;
  }

  private forEachChunkNear(x: number, z: number, rangeM: number, fn: (c: OutdoorChunk) => boolean | void): boolean {
    const cy0 = Math.floor((z - rangeM) / CHUNK_METRES);
    const cy1 = Math.floor((z + rangeM) / CHUNK_METRES);
    const cx0 = Math.floor((x - rangeM) / CHUNK_METRES);
    const cx1 = Math.floor((x + rangeM) / CHUNK_METRES);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (fn(this.chunk(cx, cy)) === true) return true;
      }
    }
    return false;
  }

  private forEachModularInteriorSolid(c: OutdoorChunk, x: number, z: number, pad: number, visitor: (b: WorldAABB) => boolean | void): boolean {
    return this.spatialOf(c).modularBuildings.queryAABB(x - pad, x + pad, z - pad, z + pad, ({ o }) => {
      if (o.solid || !o.lod?.interiorBuilder) return false;
      if (Math.abs(x - o.x) > o.w / 2 + pad || Math.abs(z - o.z) > o.d / 2 + pad) return false;
      const solids = o.lod.interiorBuilder().solids;
      for (let i = 0; i < solids.length; i++) {
        if (visitor(solids[i]!) === true) return true;
      }
      return false;
    });
  }

  buildingAt(x: number, z: number, y: number): BuildingHere | null {
    let found: BuildingHere | null = null;
    this.forEachChunkNear(x, z, 24, (c) => {
      const hRooms = c.houseRooms ?? [];
      for (const r of hRooms) {
        if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ && Math.abs(y - r.floorY) < 1.8) {
          found = { room: r, rooms: hRooms.filter((hr) => hr.houseId === r.houseId), furnished: c.houseFurnished?.get(r.houseId) };
          return true;
        }
      }
      return this.spatialOf(c).modularBuildings.queryAABB(x, x, z, z, ({ o }) => {
        if (!o.blueprint || !o.lod?.interiorBuilder) return false;
        if (Math.abs(x - o.x) > o.w / 2 || Math.abs(z - o.z) > o.d / 2) return false;
        const rooms = o.lod.interiorBuilder().rooms;
        for (const r of rooms) {
          if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ && Math.abs(y - (o.y + r.floorY)) < 2.1) {
            found = { obj: o, room: r, rooms };
            return true;
          }
        }
        return false;
      });
    });
    return found;
  }
  houseAt(x: number, z: number, y: number): HouseRoomZone | null {
    return this.buildingAt(x, z, y)?.room ?? null;
  }
  houseStationsNear(x: number, z: number, y: number, rangeM = 45): ActivityStation[] {
    const out: ActivityStation[] = [];
    for (const c of this.near(x, z, rangeM)) {
      for (const s of c.houseStations ?? []) {
        if (Math.hypot(s.x - x, s.z - z) <= rangeM && (s.y === undefined || Math.abs(y - s.y) < 3.6)) out.push(s);
      }
      for (const o of c.objects) {
        if (o.kind !== 'building' || o.solid || !o.blueprint || !o.lod?.interiorBuilder) continue;
        if (Math.abs(x - o.x) > o.w / 2 + 1 || Math.abs(z - o.z) > o.d / 2 + 1) continue;
        for (const s of o.lod.interiorBuilder().stations) {
          if (Math.hypot(s.x - x, s.z - z) <= rangeM && (s.y === undefined || Math.abs(y - s.y) < 3.6)) out.push(s);
        }
      }
    }
    return out;
  }
  /** The open-world modular building representing a place, when one stands in the street. */
  buildingOf(placeId: string): OutdoorObject | null {
    const pos = worldMapChunkDb.placeWorldCoords(this.world, placeId);
    if (!pos) return null;
    return this.chunk(pos.cx, pos.cy).objects.find((o) => o.kind === 'building' && o.placeId === placeId) ?? null;
  }
  isDoorOpen(key: string): boolean {
    return this.openedDoors.has(key);
  }
  isDoorClosed(key: string): boolean {
    return this.closedDoors.has(key);
  }
  getOpenDoorKeys(): ReadonlySet<string> {
    return this.openedDoors;
  }
  getClosedDoorKeys(): ReadonlySet<string> {
    return this.closedDoors;
  }
  setDoorOpen(key: string, open: boolean): void {
    if (open) this.closedDoors.delete(key);
    if (this.openedDoors.has(key) === open) return;
    if (open) this.openedDoors.add(key);
    else this.openedDoors.delete(key);
    this.recutForDoorKey(key);
  }
  /** Toggle a hinged door between pinned-open and latched-closed. Returns true if now open. */
  toggleDoor(key: string): boolean {
    if (this.openedDoors.has(key)) {
      this.openedDoors.delete(key);
      this.closedDoors.add(key);
      this.recutForDoorKey(key);
      return false;
    }
    this.closedDoors.delete(key);
    this.openedDoors.add(key);
    this.recutForDoorKey(key);
    return true;
  }
  private recutForDoorKey(key: string): void {
    const houseId = key.split(':')[0];
    for (const [ck, c] of this.whole) {
      if (!this.chunks.has(ck)) continue;
      if (!c.houseDoors?.length && !this.chunks.get(ck)?.houseDoors?.some((d) => d.key.startsWith(`${houseId}:`))) continue;
      this.chunks.set(ck, this.asCut(c));
    }
  }
  /** Ground-floor hinged doors on nearby modular buildings (`o.blueprint`). */
  modularDoorsNear(x: number, z: number, rangeM: number): ModularDoorSpec[] {
    const out: ModularDoorSpec[] = [];
    for (const c of this.near(x, z, rangeM + 14)) {
      for (const o of c.objects) {
        if (o.kind !== 'building' || !o.blueprint) continue;
        if (Math.hypot(o.x - x, o.z - z) > rangeM + Math.max(o.w, o.d)) continue;
        for (const d of modularDoorSpecs(o)) {
          if (Math.hypot(d.x - x, d.z - z) <= rangeM) out.push(d);
        }
      }
    }
    return out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  laddersNear(x: number, z: number, rangeM: number): LadderSpec[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.ladders ?? [])
      .filter((l) => Math.hypot(l.x - x, l.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  polesNear(x: number, z: number, rangeM: number): PoleSpec[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.poles ?? [])
      .filter((p) => !p.down && Math.hypot(p.x - x, p.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  gasValvesNear(x: number, z: number, rangeM: number): GasValveSpot[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.gasValves ?? [])
      .filter((v) => Math.hypot(v.x - x, v.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  manholesNear(x: number, z: number, rangeM: number): (StreetManhole & { district: string })[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => (c.district ? (c.under?.manholes ?? []).map((m) => ({ ...m, district: c.district! })) : []))
      .filter((m) => Math.hypot(m.x - x, m.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  manholeForRoom(district: string, roomId: string): StreetManhole | null {
    const tile = worldMapChunkDb.layout(this.world).cities.get(district);
    if (!tile) return null;
    const list = this.chunk(tile.cx, tile.cy).under?.manholes ?? [];
    return list.find((m) => m.roomId === roomId) ?? list.find((m) => m.primary) ?? list[0] ?? null;
  }
  plumbingNear(x: number, z: number, rangeM: number): PlumbingSpot[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.under?.plumbing ?? [])
      .filter((p) => Math.hypot(p.x - x, p.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  wireSpansForPole(poleId: string): WireSpanSpec[] {
    const out: WireSpanSpec[] = [];
    for (const c of this.chunks.values()) {
      for (const ws of c.wireSpans ?? []) {
        if (!ws.down && (ws.poleAId === poleId || ws.poleBId === poleId)) out.push(ws);
      }
    }
    return out;
  }
  houseDoorsNear(x: number, z: number, rangeM: number): { key: string; x: number; z: number }[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.houseDoors ?? [])
      .filter((d) => Math.hypot(d.x - x, d.z - z) <= rangeM);
  }
  surfaceLandmarksNear(x: number, z: number, rangeM: number): { id: string; label: string; kind: SurfaceLandmarkKind; x: number; z: number }[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.surfaceLandmarks ?? [])
      .filter((lm) => Math.hypot(lm.x - x, lm.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  isruNear(x: number, z: number, rangeM: number): { id: string; label: string; arcane: boolean; x: number; z: number }[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.isruStations ?? [])
      .filter((st) => Math.hypot(st.x - x, st.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  hydroBaysNear(x: number, z: number, rangeM: number): { id: string; label: string; arcane: boolean; x: number; z: number }[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.hydroBays ?? [])
      .filter((st) => Math.hypot(st.x - x, st.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  launchPadsNear(x: number, z: number, rangeM: number): { id: string; x: number; y: number; z: number; spec: RocketPadSpec }[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.launchPads ?? [])
      .filter((p) => Math.hypot(p.x - x, p.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  civicPropsNear(
    x: number,
    z: number,
    rangeM: number,
  ): { id: string; kind: 'notice-board' | 'law-post' | 'trade-stall' | 'banner-pole'; label: string; areaName: string; x: number; z: number }[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.civicProps ?? [])
      .filter((p) => Math.hypot(p.x - x, p.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  hazardsNear(x: number, z: number, rangeM: number): HazardSite[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.hazardSites ?? [])
      .filter((hs) => Math.hypot(hs.x - x, hs.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  industrySitesNear(x: number, z: number, rangeM: number): IndustrySite[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.industrySites ?? [])
      .filter((st) => Math.hypot(st.x - x, st.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  workshopsNear(x: number, z: number, rangeM: number): WorkshopSite[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.workshopSites ?? [])
      .filter((ws) => Math.hypot(ws.x - x, ws.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  sanitationNear(x: number, z: number, rangeM: number): SanitationSpot[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.sanitationSpots ?? [])
      .filter((s) => Math.hypot(s.x - x, s.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  gatheringsNear(x: number, z: number, rangeM: number): GatheringSpot[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.gatheringSpots ?? [])
      .filter((g) => Math.hypot(g.x - x, g.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  businessesNear(x: number, z: number, rangeM: number): BusinessSpot[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.businessSpots ?? [])
      .filter((b) => Math.hypot(b.x - x, b.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  justiceNear(x: number, z: number, rangeM: number): JusticeSpot[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.justiceSpots ?? [])
      .filter((j) => Math.hypot(j.x - x, j.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  ceremoniesNear(x: number, z: number, rangeM: number): CeremonySpot[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.ceremonySpots ?? [])
      .filter((s) => Math.hypot(s.x - x, s.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  barnsNear(x: number, z: number, rangeM: number): BarnSpot[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.barnSpots ?? [])
      .filter((s) => Math.hypot(s.x - x, s.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  caravansNear(x: number, z: number, rangeM: number): CaravanSpot[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.caravanSpots ?? [])
      .filter((s) => Math.hypot(s.x - x, s.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  railDepotsNear(x: number, z: number, rangeM: number): NonNullable<OutdoorChunk['railCorridor']>[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => (c.railCorridor ? [c.railCorridor] : []))
      .filter((r) => Math.hypot(r.depotX - x, r.depotZ - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.depotX - x, a.depotZ - z) - Math.hypot(b.depotX - x, b.depotZ - z));
  }
  transitStopsNear(x: number, z: number, rangeM: number): TransitStop[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.transitStops ?? [])
      .filter((s) => Math.hypot(s.x - x, s.z - z) <= rangeM || Math.hypot(s.roadX - x, s.roadZ - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  private isParkPlace(placeId: string | undefined): boolean {
    if (!placeId) return false;
    const tags = this.world.places[placeId]?.tags ?? [];
    return tags.some((t) => /^(park|garden|square|green|meadow|forest|glade|cemetery)$/.test(t));
  }
  private inOpenGreenArea(c: OutdoorChunk, x: number, z: number, pad = 2.0): boolean {
    return c.doors.some(
      (d) =>
        d.openAir &&
        this.isParkPlace(d.placeId) &&
        d.area &&
        x >= d.area.minX - pad &&
        x <= d.area.maxX + pad &&
        z >= d.area.minZ - pad &&
        z <= d.area.maxZ + pad,
    );
  }
  /** The ways from the doors of what stands to the street they open onto: people come and go there. */
  private doorways(c: OutdoorChunk, objects: readonly OutdoorObject[]): readonly WorldAABB[] {
    let ways = this.ways.get(objects);
    if (!ways) {
      const [ox, oz] = [c.cx * CHUNK_METRES, c.cy * CHUNK_METRES];
      const map = worldMapChunkDb.getChunk(this.world, c.cx, c.cy);
      const fronts = [
        // As the people who live there walk, whatever the house itself is drawn from.
        ...[...map.plots, ...map.infill].map((b) => {
          const side = b.front === 'north' ? -1 : 1;
          return { x: ox + b.x * METRES_PER_UNIT, z: oz + (b.y + (side * b.h) / 2) * METRES_PER_UNIT, side };
        }),
        ...objects.flatMap((o) => {
          if (o.kind !== 'building' || !o.blueprint) return [];
          const side = o.blueprint.front === 'north' ? -1 : 1;
          return [{ x: o.x, z: o.z + (side * o.d) / 2, side }];
        }),
      ];
      ways = fronts.map(({ x, z, side }) => {
        let out = 1.5;
        while (out < 24 && !c.wayAt(x, z + side * out)) out += 1.5;
        const to = z + side * (out < 24 ? out : 3);
        return { minX: x - 1.2, maxX: x + 1.2, minZ: Math.min(z, to), maxZ: Math.max(z, to), baseM: 0, heightM: 0 };
      });
      this.ways.set(objects, ways);
    }
    return ways;
  }
  private readonly ways = new WeakMap<readonly OutdoorObject[], WorldAABB[]>();
  private isLotClear(
    c: OutdoorChunk,
    solids: readonly WorldAABB[],
    objects: readonly OutdoorObject[],
    x: number,
    z: number,
    hw: number,
    hd: number,
    allowPark = false,
  ): boolean {
    if (!allowPark && this.inOpenGreenArea(c, x, z, Math.max(hw, hd))) return false;
    // Off the railway, with room to step out of the door.
    if (c.railCorridor && Math.abs(z - c.railCorridor.z) < hd + 5) return false;
    if (solids.some((s) => s.maxX > x - hw && s.minX < x + hw && s.maxZ > z - hd && s.minZ < z + hd)) return false;
    if (
      objects.some(
        (o) =>
          (o.solid || o.kind === 'building' || isTree(o) || o.kind === 'bench' || o.kind === 'street-lamp') &&
          Math.abs(o.x - x) < o.w / 2 + hw &&
          Math.abs(o.z - z) < o.d / 2 + hd,
      )
    ) {
      return false;
    }
    if (this.doorways(c, objects).some((s) => s.maxX > x - hw && s.minX < x + hw && s.maxZ > z - hd && s.minZ < z + hd)) return false;
    const onChunkDeck = (px: number, pz: number) =>
      !c.deck || c.deck.some((r) => Math.abs(px - r.x) <= r.w / 2 - 0.5 && Math.abs(pz - r.z) <= r.d / 2 - 0.5);
    // All of the ground it would stand on, edges and all, and the step before its door.
    if (c.wayAt(x, z + hd + 1.2) === 'road') return false;
    const [across, deep] = [Math.max(2, Math.ceil((hw * 2) / 3)), Math.max(2, Math.ceil((hd * 2) / 3))];
    for (let i = 0; i <= across; i++)
      for (let k = 0; k <= deep; k++) {
        const px = x + ((i / across) * 2 - 1) * hw;
        const pz = z + ((k / deep) * 2 - 1) * hd;
        if (c.wayAt(px, pz) || !onChunkDeck(px, pz)) return false;
        if (inWater(c.water, px, pz, 0.5) && !this.bridged(c, px, pz, 0.5)) return false;
      }
    return true;
  }
  private findWorkLot(
    c: OutdoorChunk,
    solids: readonly WorldAABB[],
    objects: readonly OutdoorObject[],
    anchorX: number,
    anchorZ: number,
    w: number,
    d: number,
  ): { x: number; z: number } | null {
    const hw = w / 2 + 0.6;
    const hd = d / 2 + 0.6;
    const ox = c.cx * CHUNK_METRES;
    const oz = c.cy * CHUNK_METRES;
    // Keep building footprints inside the chunk bounds so streaming/cutaway stays consistent.
    const inChunk = (cx: number, cz: number) =>
      cx - hw >= ox + 4 && cx + hw <= ox + CHUNK_METRES - 4 && cz - hd >= oz + 4 && cz + hd <= oz + CHUNK_METRES - 4;
    const rings = [14, 22, 30, 38, 48, 58, 70];
    const yardHw = Math.min(hw, 3.0);
    const yardHd = 1.8;
    const isYardClear = (yx: number, yz: number) =>
      !this.inOpenGreenArea(c, yx, yz, Math.max(yardHw, yardHd)) &&
      !(inWater(c.water, yx, yz, 0.5) && !this.bridged(c, yx, yz, 0.5)) &&
      (!c.deck || c.deck.some((r) => Math.abs(yx - r.x) <= r.w / 2 - 0.5 && Math.abs(yz - r.z) <= r.d / 2 - 0.5)) &&
      !solids.some((s) => s.maxX > yx - yardHw && s.minX < yx + yardHw && s.maxZ > yz - yardHd && s.minZ < yz + yardHd) &&
      !objects.some(
        (o) =>
          (o.solid || o.kind === 'building' || isTree(o) || o.kind === 'bench' || o.kind === 'street-lamp') &&
          Math.abs(o.x - yx) < o.w / 2 + yardHw &&
          Math.abs(o.z - yz) < o.d / 2 + yardHd,
      );
    // First pass: prefer lots with a clear front-door entry yard (or street/pavement) on the south (+z) side.
    for (const r of rings) {
      const dirs: readonly [number, number][] = [
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
        [r * 0.72, r * 0.72],
        [-r * 0.72, r * 0.72],
        [r * 0.72, -r * 0.72],
        [-r * 0.72, -r * 0.72],
      ];
      for (const [dx, dz] of dirs) {
        const cx = anchorX + dx;
        const cz = anchorZ + dz;
        if (!inChunk(cx, cz)) continue;
        if (this.isLotClear(c, solids, objects, cx, cz, hw, hd) && isYardClear(cx, cz + hd + yardHd)) {
          return { x: cx, z: cz };
        }
      }
    }
    // Second pass: deterministic coarse grid scan across the chunk for the closest lot with a clear front entry yard.
    let best: { x: number; z: number; dist: number } | null = null;
    const step = w > 12 ? 4 : 8;
    for (let gx = ox + 12; gx <= ox + CHUNK_METRES - 12; gx += step) {
      for (let gz = oz + 12; gz <= oz + CHUNK_METRES - 12; gz += step) {
        if (!inChunk(gx, gz)) continue;
        const dist = Math.hypot(gx - anchorX, gz - anchorZ);
        if (best && dist >= best.dist) continue;
        if (this.isLotClear(c, solids, objects, gx, gz, hw, hd) && isYardClear(gx, gz + hd + yardHd)) {
          best = { x: gx, z: gz, dist };
        }
      }
    }
    if (best) return { x: best.x, z: best.z };
    // Fallback for dense chunks: allow footprint-only clear lot so no work building is lost.
    for (const r of rings) {
      const dirs: readonly [number, number][] = [
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
        [r * 0.72, r * 0.72],
        [-r * 0.72, r * 0.72],
        [r * 0.72, -r * 0.72],
        [-r * 0.72, -r * 0.72],
      ];
      for (const [dx, dz] of dirs) {
        const cx = anchorX + dx;
        const cz = anchorZ + dz;
        if (!inChunk(cx, cz)) continue;
        if (this.isLotClear(c, solids, objects, cx, cz, hw, hd)) return { x: cx, z: cz };
      }
    }
    return null;
  }
  /** Ground for a large building: the largest of its real sizes that fits, with room for `yard` metres in front of it. */
  private roomFor(
    c: OutdoorChunk,
    solids: readonly WorldAABB[],
    objects: readonly OutdoorObject[],
    door: { x: number; z: number },
    kind: BigBuilding,
    yard = 0,
  ): (TrueSize & { x: number; z: number }) | null {
    const trad = this.traditionFor(c.district);
    const lotScale = isStandardTradition(trad) ? 1 : Math.max(0.8, Math.min(1.25, architectureForTradition(trad).storeyHeightM / 2.8));
    for (const size of trueSizes(kind, districtKitOf(this.world, c.district)?.id, lotScale)) {
      const lot = this.findWorkLot(c, solids, objects, door.x, door.z, size.w, size.d + yard);
      if (lot) return { ...size, x: lot.x, z: lot.z - yard / 2 };
    }
    return null;
  }
  private findLandmarkLot(
    c: OutdoorChunk,
    solids: readonly WorldAABB[],
    objects: readonly OutdoorObject[],
    anchorX: number,
    anchorZ: number,
    w: number,
    d: number,
    plazaSetback = 2.0,
  ): { x: number; z: number } | null {
    const hw = w / 2 + 0.8;
    const hd = d / 2 + 0.8;
    const ox = c.cx * CHUNK_METRES;
    const oz = c.cy * CHUNK_METRES;
    const inChunk = (cx: number, cz: number) =>
      cx - hw >= ox + 4 && cx + hw <= ox + CHUNK_METRES - 4 && cz - hd >= oz + 4 && cz + hd <= oz + CHUNK_METRES - 4;
    const railClear = (cz: number) => !c.railCorridor || Math.abs(cz - c.railCorridor.z) >= d / 2 + 5.5;
    const yardHw = Math.min(hw, 3.6);
    const yardHd = Math.max(1.8, plazaSetback);
    const isYardClear = (yx: number, yz: number) =>
      !this.inOpenGreenArea(c, yx, yz, Math.max(yardHw, yardHd)) &&
      railClear(yz) &&
      !(inWater(c.water, yx, yz, 0.5) && !this.bridged(c, yx, yz, 0.5)) &&
      (!c.deck || c.deck.some((r) => Math.abs(yx - r.x) <= r.w / 2 - 0.5 && Math.abs(yz - r.z) <= r.d / 2 - 0.5)) &&
      !solids.some((s) => s.maxX > yx - yardHw && s.minX < yx + yardHw && s.maxZ > yz - yardHd && s.minZ < yz + yardHd) &&
      !objects.some(
        (o) =>
          (o.solid || o.kind === 'building' || isTree(o) || o.kind === 'bench' || o.kind === 'street-lamp') &&
          Math.abs(o.x - yx) < o.w / 2 + yardHw &&
          Math.abs(o.z - yz) < o.d / 2 + yardHd,
      );
    let best: { x: number; z: number; dist: number } | null = null;
    for (let gx = ox + 14; gx <= ox + CHUNK_METRES - 14; gx += 2.5) {
      for (let gz = oz + 14; gz <= oz + CHUNK_METRES - 14; gz += 2.5) {
        if (!inChunk(gx, gz) || !railClear(gz)) continue;
        const dist = Math.hypot(gx - anchorX, gz - anchorZ);
        if (best && dist >= best.dist) continue;
        if (this.isLotClear(c, solids, objects, gx, gz, hw, hd) && isYardClear(gx, gz + hd + yardHd * 0.6)) {
          best = { x: gx, z: gz, dist };
        }
      }
    }
    return best ? { x: best.x, z: best.z } : null;
  }
  private buildWorkBuilding(
    c: OutdoorChunk,
    id: string,
    x: number,
    z: number,
    y: number,
    category: BuildingCategory,
    placeKind: string,
    label: string,
    w: number,
    d: number,
    storeys: number,
    extraParts: PropPart[] = [],
    archetype?: BuildingArchetypeId,
  ): { obj: OutdoorObject; solids: WorldAABB[]; doorX: number; doorZ: number } {
    const kit = districtKitOf(this.world, c.district)?.id ?? 'modern';
    const trad = this.traditionFor(c.district);
    const arch = isStandardTradition(trad) ? undefined : architectureForTradition(trad);
    const bp = blueprintFor({
      id,
      category,
      placeKind,
      kit,
      w,
      d,
      storeys,
      front: 'south',
      ...(archetype ? { archetype } : {}),
      ...(arch
        ? {
            scaleTraditionId: trad.id,
            architecture: arch,
            ...(trad.acceptedFits.length ? { acceptedFits: trad.acceptedFits } : {}),
            ...(trad.inclusive ? { inclusive: true } : {}),
          }
        : {}),
    });
    const far = buildFarHull(bp);
    const mid = [...buildMidFacade(bp, { named: true }), ...extraParts];
    const obj: OutdoorObject = {
      id,
      kind: 'building',
      x,
      y,
      z,
      w,
      d,
      h: mid.reduce((m, p) => Math.max(m, p.y + p.h), storeys * bp.storeyH),
      parts: mid,
      solid: false,
      houseFall: 0,
      blueprint: bp,
      label,
      lod: {
        far,
        mid,
        nearBuilder: () => buildNearModularShell(bp, { placeId: id, label }),
        interiorBuilder: (() => {
          let cached: ModularInteriorResult | null = null;
          return (own) => (own ? buildModularInterior(bp, x, z, y, own) : (cached ??= buildModularInterior(bp, x, z, y)));
        })(),
      },
    };
    const solids = perimeterWallSolids(bp, x, z, y);
    return { obj, solids, doorX: x, doorZ: z + d / 2 + 1.0 };
  }
  private withBarnsAndCaravans(c: OutdoorChunk): OutdoorChunk {
    if (!c.district || !c.doors.length) return c;
    let objects = c.objects;
    let solids = c.solids;
    let barnSpots = c.barnSpots;
    let caravanSpots = c.caravanSpots;

    const nonParkDoors = c.doors.filter((d) => !this.isParkPlace(d.placeId));
    const pd = paddocksOf(this.world).find((p) => p.district === c.district);
    if (pd && nonParkDoors.length) {
      const door =
        nonParkDoors.find((d) => d.placeId === pd.placeId) ??
        nonParkDoors.find((d) => (this.world.places[d.placeId]?.tags ?? []).some((t) => /farm|stable|pasture|market|warehouse/.test(t))) ??
        nonParkDoors[0]!;
      const lot = this.roomFor(c, solids, objects, door, 'barn', 5);
      if (lot) {
        const bx = lot.x;
        const bz = lot.z;
        const by = c.land?.patch.at(bx, bz) ?? 0;
        const id = `${c.key}:barn:${pd.id}`;
        const grass = pd.pastureQuality >= 70 ? '#4d7c0f' : pd.pastureQuality >= 40 ? '#84a92c' : '#a18842';
        const [post, gate] = [lot.w / 2 - 0.15, lot.d / 2 + 3.9];
        const paddockParts: PropPart[] = [
          box(0, 0, lot.d / 2 + 2, lot.w, 0.08, 4.0, grass),
          box(-post, 0.08, gate, 0.16, 1.05, 0.16, '#6b4226'),
          box(post, 0.08, gate, 0.16, 1.05, 0.16, '#6b4226'),
          box(-post, 0.72, lot.d / 2 + 2, 0.1, 0.1, 3.8, '#6b4226'),
          box(post, 0.72, lot.d / 2 + 2, 0.1, 0.1, 3.8, '#6b4226'),
          // Open center gate so players & farmhands walk straight through the paddock into the barn door
          box(-(post + 1.8) / 2, 0.72, gate, post - 1.8, 0.1, 0.1, '#6b4226'),
          box((post + 1.8) / 2, 0.72, gate, post - 1.8, 0.1, 0.1, '#6b4226'),
          cyl(-post * 0.6, 0.08, lot.d / 2 + 1.85, 1.3, 1.1, '#eab308', 0.98),
          box(post * 0.6, 0.08, lot.d / 2 + 2.05, 1.6, 0.48, 0.64, '#475569'),
          box(post * 0.6, 0.48, lot.d / 2 + 2.05, 1.4, 0.1, 0.48, '#38bdf8'),
        ];
        const built = this.buildWorkBuilding(c, id, bx, bz, by, 'barn', 'barn', pd.name, lot.w, lot.d, lot.storeys, paddockParts);
        objects = [...objects, built.obj];
        solids = [...solids, ...built.solids];
        barnSpots = [
          ...(barnSpots ?? []),
          {
            id,
            paddockId: pd.id,
            name: pd.name,
            era: pd.era as IndustryEra,
            district: c.district,
            pastureQuality: pd.pastureQuality,
            manureStored: pd.manureStored,
            x: built.doorX,
            y: by,
            z: built.doorZ,
          },
        ];
      }
    }

    const cv = activeCaravansOf(this.world).find((v) => v.toDistrict === c.district && v.status !== 'docked');
    if (cv && nonParkDoors.length) {
      const door =
        nonParkDoors.find((d) => d.placeId === cv.targetShopId) ??
        nonParkDoors.find((d) => (this.world.places[d.placeId]?.tags ?? []).some((t) => /shop|market|warehouse|factory/.test(t))) ??
        nonParkDoors[0]!;
      const offsets: readonly [number, number][] = [
        [6.5, 7.5],
        [-6.5, 7.5],
        [9.5, 2.5],
        [-9.5, 2.5],
        [11.5, 8.5],
        [-11.5, 8.5],
      ];
      const roomFor = (long: number) =>
        offsets.find(([dx, dz]) => this.isLotClear(c, solids, objects, door.x + dx, door.z + dz + long, 1.9, 2.6 + long));
      // Its oxen stand before it where there is room for them, and are off grazing where there isn't.
      const withTeam = cv.era === 'medieval' ? roomFor(TEAM_ROOM / 2) : undefined;
      const picked = withTeam ?? roomFor(0);
      if (picked) {
        const cx = door.x + picked[0];
        const cz = door.z + picked[1];
        const cy = c.land?.patch.at(cx, cz) ?? 0;
        const parts = caravanVehicleParts(cv.era as IndustryEra);
        const h = parts.reduce((m, p) => Math.max(m, p.y + p.h), 2.6);
        const id = `${c.key}:caravan:${cv.id}`;
        objects = [...objects, { id, kind: 'site', x: cx, y: cy, z: cz, w: 2.6, d: 4.6, h, parts, solid: true }];
        solids = [...solids, { minX: cx - 1.3, maxX: cx + 1.3, minZ: cz - 2.3, maxZ: cz + 2.3, baseM: cy, heightM: h }];
        if (withTeam) solids = [...solids, { minX: cx - 0.95, maxX: cx + 0.95, minZ: cz + 2.3, maxZ: cz + 4.2, baseM: cy, heightM: 1.5 }];
        caravanSpots = [
          ...(caravanSpots ?? []),
          {
            id,
            caravanId: cv.id,
            label: cv.label,
            era: cv.era as IndustryEra,
            toDistrict: cv.toDistrict,
            escortReward: cv.escortReward,
            ...(withTeam ? { team: true as const } : {}),
            x: cx,
            y: cy,
            z: cz,
          },
        ];
      }
    }

    if (objects === c.objects) return c;
    return { ...c, objects, solids, ...(barnSpots ? { barnSpots } : {}), ...(caravanSpots ? { caravanSpots } : {}) };
  }
  private withCeremonies(c: OutdoorChunk): OutdoorChunk {
    if (!c.district || !c.doors.length) return c;
    const all = Object.values(householdsStateOf(this.world).byHome).filter((h) => h.engagement?.active && h.engagement.ceremonyVenueId);
    if (!all.length) return c;
    const match = all.find((h) => c.doors.some((d) => d.placeId === h.engagement!.ceremonyVenueId));
    if (!match?.engagement?.ceremonyVenueId) return c;
    const door = c.doors.find((d) => d.placeId === match.engagement!.ceremonyVenueId)!;
    const offsets: readonly [number, number][] = [
      [0, 9.5],
      [7.5, 8.5],
      [-7.5, 8.5],
      [9.5, -5.5],
      [-9.5, -5.5],
    ];
    const solidFree = (x: number, z: number) => !c.solids.some((s) => s.maxX > x - 2.6 && s.minX < x + 2.6 && s.maxZ > z - 2.2 && s.minZ < z + 2.2);
    const roadFree = (x: number, z: number) => c.wayAt(x, z) !== 'road';
    const picked = offsets.find(([dx, dz]) => solidFree(door.x + dx, door.z + dz) && roadFree(door.x + dx, door.z + dz)) ?? [0, 9.5];
    const cx = door.x + picked[0];
    const cz = door.z + picked[1];
    const cy = c.land?.patch.at(cx, cz) ?? 0;
    const era = (match.engagement.era ?? inferCivicEraStyle(this.world, c.district)) as CivicEraStyle;
    const parts = ceremonyPropParts(era);
    const h = parts.reduce((m, p) => Math.max(m, p.y + p.h), 3.2);
    const id = `${c.key}:ceremony:${match.homeId}`;
    const obj: OutdoorObject = { id, kind: 'site', x: cx, y: cy, z: cz, w: 5.2, d: 4.4, h, parts, solid: false };
    const spot: CeremonySpot = {
      id,
      era,
      label: match.engagement.ceremonyKind,
      venueId: match.engagement.ceremonyVenueId,
      district: c.district,
      guests: match.engagement.guests,
      x: cx,
      y: cy,
      z: cz,
    };
    return { ...c, objects: [...c.objects, obj], ceremonySpots: [...(c.ceremonySpots ?? []), spot] };
  }
  private withJusticeProps(c: OutdoorChunk): OutdoorChunk {
    if (!c.district || !c.doors.length) return c;
    const civic = civicStreetOf(this.world, c.district);
    const nonParkDoors = c.doors.filter((d) => !this.isParkPlace(d.placeId));
    const door =
      nonParkDoors.find((d) => this.world.places[d.placeId]?.tags.some((t) => /civic|hall|government|court/.test(t))) ??
      nonParkDoors.find((d) => this.world.places[d.placeId]?.public) ??
      nonParkDoors[0];
    if (!door) return c;
    const era = civic?.eraStyle ?? inferCivicEraStyle(this.world, c.district);
    const theme = JUSTICE_THEMES[era];
    const id = `${c.key}:justice:${c.district}`;
    // One court is enough, and the one people can really be taken to is the one.
    const real = c.doors.find((d) => this.world.places[d.placeId]?.kind === 'courthouse');
    if (real) {
      const spot: JusticeSpot = {
        id,
        era,
        label: theme.courtName,
        district: c.district,
        placeId: real.placeId,
        x: real.x,
        y: c.land?.patch.at(real.x, real.z) ?? 0,
        z: real.z,
      };
      return { ...c, justiceSpots: [...(c.justiceSpots ?? []), spot] };
    }
    const lot = this.roomFor(c, c.solids, c.objects, door, 'court', 1);
    if (!lot) return c;
    const jx = lot.x;
    const jz = lot.z;
    const jy = c.land?.patch.at(jx, jz) ?? 0;
    // Era notice pillar & scales placed right beside the courthouse front steps
    const pillarParts: PropPart[] = [
      box(-lot.w * 0.4, 0, lot.d / 2 + 0.7, 0.56, 2.2, 0.56, theme.primary),
      box(-lot.w * 0.4, 2.2, lot.d / 2 + 0.7, 0.72, 0.2, 0.72, theme.trim),
      box(-lot.w * 0.4, 1.3, lot.d / 2 + 1, 0.36, 0.5, 0.04, '#fef3c7'),
    ];
    const built = this.buildWorkBuilding(c, id, jx, jz, jy, 'courthouse', 'courthouse', theme.courtName, lot.w, lot.d, lot.storeys, pillarParts);
    const spot: JusticeSpot = { id, era, label: theme.courtName, district: c.district, placeId: door.placeId, x: built.doorX, y: jy, z: built.doorZ };
    return {
      ...c,
      objects: [...c.objects, built.obj],
      solids: [...c.solids, ...built.solids],
      justiceSpots: [...(c.justiceSpots ?? []), spot],
    };
  }
  private withOwnedBusinesses(c: OutdoorChunk): OutdoorChunk {
    const list = businessesOf(this.world).filter((b) => b.district === c.district);
    if (!list.length || !c.doors.length) return c;
    const objects = [...c.objects];
    const solids = [...c.solids];
    const businessSpots = [...(c.businessSpots ?? [])];
    for (const biz of list) {
      const door = c.doors.find((d) => d.placeId === biz.placeId);
      if (!door) continue;
      // Attach the era signboard directly to the real storefront building matching `biz.placeId` (no free-standing site prop).
      const idx = objects.findIndex((o) => o.kind === 'building' && o.placeId === biz.placeId);
      const id = `${c.key}:biz:${biz.id}`;
      let sx = door.x;
      let sz = door.z;
      let sy = c.land?.patch.at(sx, sz) ?? 0;
      if (idx >= 0) {
        const b = objects[idx]!;
        const flip = b.blueprint?.front === 'north' ? -1 : 1;
        const signColor = biz.open ? (biz.staff.length > 0 ? '#15803d' : '#d97706') : '#64748b';
        const attached: PropPart[] = [
          box(b.w * 0.34 * flip, 2.35, (b.d / 2 + 0.32) * flip, 0.92, 0.62, 0.1, signColor, biz.open),
          box(b.w * 0.34 * flip, 2.97, (b.d / 2 + 0.22) * flip, 0.12, 0.08, 0.44, '#334155'),
        ];
        const nextParts = [...b.parts, ...attached];
        objects[idx] = {
          ...b,
          parts: nextParts,
          ...(b.lod ? { lod: { ...b.lod, mid: [...b.lod.mid, ...attached] } } : {}),
        };
        sx = b.x;
        sz = b.z + flip * (b.d / 2 + 1.0);
        sy = b.y;
      }
      businessSpots.push({
        id,
        businessId: biz.id,
        kind: biz.kind,
        name: biz.name,
        placeId: biz.placeId,
        district: biz.district,
        era: biz.era,
        open: biz.open,
        staffCount: biz.staff.length,
        x: sx,
        y: sy,
        z: sz,
      });
    }
    return businessSpots.length === (c.businessSpots?.length ?? 0) ? c : { ...c, objects, solids, businessSpots };
  }
  private withTownGatherings(c: OutdoorChunk): OutdoorChunk {
    const g = townLifeOf(this.world).activeGathering;
    if (!g || !c.district || c.district !== g.district || !c.doors.length) return c;
    const door = c.doors.find((d) => d.placeId === g.venueId) ?? c.doors.find((d) => this.world.places[d.placeId]?.public) ?? c.doors[0];
    if (!door) return c;
    const candidates: readonly [number, number][] = [
      [8.5, 9.5],
      [-8.5, 9.5],
      [0, 11.5],
      [11.5, -6.5],
      [-11.5, -6.5],
      [14.5, 2],
      [-14.5, 2],
      [0, -12.5],
      [9, -11],
      [-9, -11],
    ];
    const solidFree = (x: number, z: number) => !c.solids.some((s) => s.maxX > x - 2.9 && s.minX < x + 2.9 && s.maxZ > z - 2.4 && s.minZ < z + 2.4);
    const roadFree = (x: number, z: number) =>
      ![
        [0, 0],
        [-2.2, 0],
        [2.2, 0],
        [0, -1.8],
        [0, 1.8],
      ].some(([ox, oz]) => c.wayAt(x + ox, z + oz) === 'road');
    const picked = candidates.find(([dx, dz]) => solidFree(door.x + dx, door.z + dz) && roadFree(door.x + dx, door.z + dz)) ??
      candidates.find(([dx, dz]) => solidFree(door.x + dx, door.z + dz)) ?? [8.5, 9.5];
    const gx = door.x + picked[0];
    const gz = door.z + picked[1];
    const gy = c.land?.patch.at(gx, gz) ?? 0;
    const parts = gatheringParts(g.kind);
    const h = parts.reduce((m, p) => Math.max(m, p.y + p.h), 2.8);
    const id = `${c.key}:gathering:${g.kind}:${g.day}`;
    const obj: OutdoorObject = { id, kind: 'site', x: gx, y: gy, z: gz, w: 4.8, d: 4.2, h, parts, solid: true };
    const spot: GatheringSpot = { id, kind: g.kind, label: g.label, venueId: g.venueId, district: g.district, x: gx, y: gy, z: gz };
    return {
      ...c,
      objects: [...c.objects, obj],
      solids: [...c.solids, { minX: gx - obj.w / 2, maxX: gx + obj.w / 2, minZ: gz - obj.d / 2, maxZ: gz + obj.d / 2, baseM: gy, heightM: obj.h }],
      gatheringSpots: [...(c.gatheringSpots ?? []), spot],
    };
  }
  private withSanitationSites(c: OutdoorChunk): OutdoorChunk {
    if (!c.district || !c.doors.length) return c;
    const site = sanitationAtDistrict(this.world, c.district);
    if (!site) return c;
    // Prefer a door separate from the vehicle workshop anchor when multiple doors exist on this chunk.
    const ws = c.workshopSites?.[0];
    const door =
      (ws ? c.doors.find((d) => Math.hypot(d.x - ws.x, d.z - ws.z) > 16 && this.world.places[d.placeId]?.public) : undefined) ??
      c.doors.find((d) => {
        const tags = this.world.places[d.placeId]?.tags ?? [];
        return (
          !this.isParkPlace(d.placeId) &&
          (tags.includes('sewer') || tags.includes('water') || tags.includes('farm') || tags.includes('smithy') || tags.includes('market'))
        );
      }) ??
      c.doors.find((d) => !this.isParkPlace(d.placeId) && this.world.places[d.placeId]?.public) ??
      c.doors.find((d) => !this.isParkPlace(d.placeId));
    if (!door) return c;
    const lot = this.roomFor(c, c.solids, c.objects, door, 'sanitation');
    if (!lot) return c;
    const sx = lot.x;
    const sz = lot.z;
    const sy = c.land?.patch.at(sx, sz) ?? 0;
    const id = `${c.key}:san:${site.id}`;
    const vent = { x: lot.w * 0.34, z: -lot.d * 0.27, h: 6.4 };
    const tankParts: PropPart[] = [
      ...(site.kind === 'treatment-works' ? [cyl(vent.x, 0, vent.z, 0.22, vent.h, '#64748b')] : []),
      cyl(
        lot.w * 0.34,
        0,
        -lot.d * 0.27,
        Math.min(3.4, lot.d * 0.24),
        2.2,
        site.era === 'arcane' ? '#67e8f9' : '#64748b',
        0.96,
        site.era === 'arcane',
      ),
    ];
    const built = this.buildWorkBuilding(c, id, sx, sz, sy, 'sanitation', site.kind, site.label, lot.w, lot.d, 1, tankParts);
    const spot: SanitationSpot = {
      id,
      siteId: site.id,
      district: site.district,
      era: site.era,
      kind: site.kind,
      label: site.label,
      fill: site.fill,
      stage: site.stage,
      odor: site.odor,
      overflowing: !!site.overflowing,
      x: built.doorX,
      y: sy,
      z: built.doorZ,
      vent: { x: sx + vent.x, y: sy + vent.h, z: sz + vent.z },
    };
    const overflowPuddles = site.overflowing
      ? [
          { n: 4801, x: built.doorX + 1.8, z: built.doorZ + 1.4, r: 0.95, long: 1.5, dir: 0.4, from: 0, always: true as const, foul: true as const },
          { n: 4802, x: built.doorX - 1.4, z: built.doorZ + 1.8, r: 0.72, long: 1.3, dir: -0.3, from: 0, always: true as const, foul: true as const },
        ]
      : [];
    return {
      ...c,
      objects: [...c.objects, built.obj],
      solids: [...c.solids, ...built.solids],
      puddles: overflowPuddles.length ? [...c.puddles, ...overflowPuddles] : c.puddles,
      sanitationSpots: [...(c.sanitationSpots ?? []), spot],
    };
  }
  private withVehicleWorkshops(c: OutdoorChunk): OutdoorChunk {
    if (!c.district || !c.doors.length) return c;
    const nonParkDoors = c.doors.filter((d) => !this.isParkPlace(d.placeId));
    const matchDoor =
      nonParkDoors.find((d) => (this.world.places[d.placeId]?.tags ?? []).some((t) => t.startsWith('vehicles:'))) ??
      nonParkDoors.find((d) => (this.world.places[d.placeId]?.tags ?? []).some((t) => ['workshop', 'smithy', 'driving-school'].includes(t))) ??
      nonParkDoors.find((d) => (this.world.places[d.placeId]?.tags ?? []).includes('warehouse'));
    const isHomeChunk = nonParkDoors.some((d) => d.placeId === this.world.characters[this.world.playerId]?.homeId);
    const door = matchDoor ?? (isHomeChunk ? (nonParkDoors.find((d) => this.world.places[d.placeId]?.public) ?? nonParkDoors[0]) : undefined);
    if (!door) return c;
    const era = inferVehicleEra(this.world, c.district);
    const theme = WORKSHOP_THEME[era];
    const lot = this.roomFor(c, c.solids, c.objects, door, 'garage');
    if (!lot) return c;
    const wx = lot.x;
    const wz = lot.z;
    const wy = c.land?.patch.at(wx, wz) ?? 0;
    const id = `${c.key}:workshop:${era}`;
    const built = this.buildWorkBuilding(c, id, wx, wz, wy, 'workshop', era === 'medieval' ? 'smithy' : 'garage', theme.label, lot.w, lot.d, 1);
    const ws: WorkshopSite = { id: `${c.key}:ws`, era, label: theme.label, district: c.district, x: built.doorX, y: wy, z: built.doorZ };
    return {
      ...c,
      objects: [...c.objects, built.obj],
      solids: [...c.solids, ...built.solids],
      workshopSites: [...(c.workshopSites ?? []), ws],
    };
  }
  private withIndustrySites(c: OutdoorChunk): OutdoorChunk {
    if (!c.district || !c.doors.length) return c;
    const here = facilitiesOf(this.world).filter((f) => f.district === c.district);
    if (!here.length) return c;
    const added: OutdoorObject[] = [];
    const addedSolids: WorldAABB[] = [];
    const industrySites: IndustrySite[] = [...(c.industrySites ?? [])];
    const gAt = (x: number, z: number) => c.land?.patch.at(x, z) ?? 0;

    const nonParkDoors = c.doors.filter((d) => !this.isParkPlace(d.placeId));
    if (!nonParkDoors.length) return c;
    let allSolids = c.solids;
    let allObjects = c.objects;

    here.forEach((f) => {
      // Anchor beside a non-park work/warehouse/shop door, strictly clear of roads, trees, parks & existing solids.
      const door =
        nonParkDoors.find((d) => {
          const tags = this.world.places[d.placeId]?.tags ?? [];
          return (
            tags.includes('warehouse') || tags.includes('factory') || tags.includes('workshop') || tags.includes('mill') || tags.includes('smithy')
          );
        }) ??
        nonParkDoors.find((d) => this.world.places[d.placeId]?.public) ??
        nonParkDoors[0]!;
      const lot = this.roomFor(c, allSolids, allObjects, door, f.kind === 'factory' ? 'factory' : f.kind === 'warehouse' ? 'warehouse' : 'works');
      if (!lot) return;
      const { w: bw, d: bd, storeys } = lot;
      const fx = lot.x;
      const fz = lot.z;
      const fy = gAt(fx, fz);
      const id = `${c.key}:industry:${f.id}:${f.era}:${f.status}`;
      const stack = f.kind === 'factory' || f.kind === 'oil-refinery' ? { x: bw * 0.34, z: -bd * 0.25, h: storeys * 3.1 + 4.8 } : null;
      const yardParts: PropPart[] = stack
        ? [cyl(stack.x, 0, stack.z, 0.85, stack.h, '#3f3f46', 0.72)]
        : f.kind === 'warehouse'
          ? [box(0, 0, bd / 2 + 0.5, bw * 0.65, 0.42, 1.0, '#94a3b8')]
          : [];
      const built = this.buildWorkBuilding(c, id, fx, fz, fy, 'industry', f.kind, f.name, bw, bd, storeys, yardParts);
      added.push(built.obj);
      addedSolids.push(...built.solids);
      allObjects = [...allObjects, built.obj];
      allSolids = [...allSolids, ...built.solids];
      industrySites.push({
        id: `${c.key}:ind:${f.id}`,
        facilityId: f.id,
        kind: f.kind,
        era: f.era,
        label: f.name,
        status: f.status,
        x: built.doorX,
        y: fy,
        z: built.doorZ,
        vent: { x: fx + (stack?.x ?? bw * 0.2), y: fy + (stack?.h ?? storeys * 3.1 + 2.4), z: fz + (stack?.z ?? 0) },
      });
    });

    return {
      ...c,
      objects: [...c.objects, ...added],
      solids: [...c.solids, ...addedSolids],
      industrySites,
    };
  }
  private withBuildingHazards(c: OutdoorChunk): OutdoorChunk {
    const hazardSites: HazardSite[] = [];
    const added: OutdoorObject[] = [];
    const addedSolids: WorldAABB[] = [];
    const gAt = (x: number, z: number) => c.land?.patch.at(x, z) ?? 0;

    const objects = c.objects.map((o) => {
      if (o.kind !== 'building' || !o.placeId || o.id.startsWith('house:')) return o;
      const inc = incidentAt(this.world, o.placeId);
      if (!inc) return o;
      const ov = buildingHazardOverlays(o.w, o.d, o.h, {
        ...(inc.fire ? { fire: inc.fire } : {}),
        ...(inc.charred ? { charred: inc.charred } : {}),
        ...(inc.damp ? { damp: inc.damp } : {}),
        ...(inc.gutterBlocked ? { gutterBlocked: true } : {}),
      });
      const door = c.doors.find((d) => d.placeId === o.placeId);
      let brigInfo: HazardSite['brigade'];
      if (inc.brigade) {
        const rx = (door?.x ?? o.x) + 3.6;
        const rz = (door?.z ?? o.z + o.d / 2) + 2.8;
        const ry = gAt(rx, rz);
        const rigParts = brigadeRigParts(inc.brigade.style);
        const rigH = rigParts.reduce((m, p) => Math.max(m, p.y + p.h), 2.5);
        added.push({
          id: `${c.key}:brigade:${inc.placeId}:${inc.brigade.style}`,
          kind: 'site',
          x: rx,
          y: ry,
          z: rz,
          w: 2.2,
          d: 4.4,
          h: rigH,
          parts: rigParts,
          solid: true,
        });
        addedSolids.push({ minX: rx - 1.1, maxX: rx + 1.1, minZ: rz - 2.2, maxZ: rz + 2.2, baseM: ry, heightM: rigH });
        brigInfo = {
          style: inc.brigade.style,
          rx,
          rz,
          spraying: !!inc.fire && this.world.time >= inc.brigade.arrivesAt,
        };
      }
      hazardSites.push({
        id: `place:${inc.placeId}`,
        kind: 'place',
        placeId: inc.placeId,
        label: inc.name,
        x: door?.x ?? o.x,
        y: o.y,
        z: door?.z ?? o.z + o.d / 2,
        h: o.h,
        fire: inc.fire ?? 0,
        damp: inc.damp ?? 0,
        gutterBlocked: !!inc.gutterBlocked,
        charred: inc.charred ?? 0,
        ...(brigInfo ? { brigade: brigInfo } : {}),
      });
      return { ...o, id: `${o.id}!hz`, parts: [...o.parts, ...ov] };
    });

    for (const h of Object.values(housesOf(this.world))) {
      const b = houseBox(h);
      if (Math.floor(b.cx / CHUNK_METRES) !== c.cx || Math.floor(b.cz / CHUNK_METRES) !== c.cy) continue;
      const fireMax = Object.values(h.fire ?? {}).reduce((m, v) => Math.max(m, v), 0);
      const dampMax = Object.values(h.damp ?? {}).reduce((m, v) => Math.max(m, v), 0);
      const worst = Object.values(h.worn ?? {}).reduce((m, v) => Math.min(m, v), 100);
      if (!fireMax && dampMax < 25 && !h.gutterBlocked && worst >= 75 && !h.brigade) continue;
      const door = exteriorDoor(h.frame) ?? exteriorDoor(h.draft);
      const hx = door ? h.at.x + (door.x + (door.axis === 'x' ? 0.5 : 0)) * HOUSE_UNIT : b.cx;
      const hz = door ? h.at.z + (door.z + (door.axis === 'z' ? 0.5 : 0)) * HOUSE_UNIT : b.maxZ;
      hazardSites.push({
        id: `house:${h.id}`,
        kind: 'house',
        houseId: h.id,
        ...(h.place ? { placeId: h.place } : {}),
        label: h.name,
        x: hx,
        y: gAt(hx, hz),
        z: hz,
        h: 4.2,
        fire: fireMax,
        damp: dampMax,
        gutterBlocked: !!h.gutterBlocked,
        charred: worst < 75 ? 100 - worst : 0,
        ...(h.brigade
          ? {
              brigade: {
                style: h.brigade.style,
                rx: hx + 3.4,
                rz: hz + 2.8,
                spraying: fireMax > 0 && this.world.time >= h.brigade.arrivesAt,
              },
            }
          : {}),
      });
    }

    if (!hazardSites.length && !added.length) return c;
    return {
      ...c,
      objects: [...objects, ...added],
      solids: [...c.solids, ...addedSolids],
      hazardSites,
    };
  }
  private withCivicStreets(c: OutdoorChunk): OutdoorChunk {
    const snap = civicStreetOf(this.world, c.district);
    if (!snap || !c.doors.length) return c;
    const isCivic = (placeId: string) => {
      const p = this.world.places[placeId];
      return !!p && p.tags.some((t) => ['civic', 'government', 'town-hall', 'council', 'square', 'plaza', 'market', 'hall'].includes(t));
    };
    const anchor = c.doors.find((d) => isCivic(d.placeId)) ?? c.doors.find((d) => this.world.places[d.placeId]?.public) ?? c.doors[0]!;
    const added: OutdoorObject[] = [];
    const addedSolids: WorldAABB[] = [];
    const civicList: NonNullable<OutdoorChunk['civicProps']> = [...(c.civicProps ?? [])];
    const flag = snap.factionColor;
    const groundAt = (x: number, z: number) => c.land?.patch.at(x, z) ?? 0;

    /** There, or as near as it can stand without being driven into. */
    const besideRoad = (x: number, z: number, w: number, d: number): [number, number] => {
      const clear = (px: number, pz: number) =>
        [-1, 0, 1].every((a) => [-1, 0, 1].every((q) => c.wayAt(px + (a * w) / 2 + a * 0.4, pz + (q * d) / 2 + q * 0.4) !== 'road'));
      for (let far = 0; far <= 8; far += 0.5)
        for (const [ux, uz] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
          [-0.7, 0.7],
          [-0.7, -0.7],
          [0.7, 0.7],
          [0.7, -0.7],
        ] as const)
          // prettier-ignore
          if (clear(x + ux * far, z + uz * far)) return [x + ux * far, z + uz * far];
      return [x, z];
    };

    // 1. Notice board
    const [nbx, nbz] = besideRoad(anchor.x - 2.6, anchor.z + 1.8, 1.6, 0.5);
    const nby = groundAt(nbx, nbz);
    const nbParts = buildProp('notice-board', 1.6, 0.5, { ...DEFAULT_PROP_COLORS, ...(flag ? { flag } : {}) }, 1);
    added.push({
      id: `${c.key}:civic:notice-board:${snap.areaId}`,
      kind: 'notice-board',
      x: nbx,
      y: nby,
      z: nbz,
      w: 1.6,
      d: 0.5,
      h: 2.26,
      parts: nbParts,
      solid: true,
    });
    addedSolids.push({ minX: nbx - 0.8, maxX: nbx + 0.8, minZ: nbz - 0.3, maxZ: nbz + 0.3, baseM: nby, heightM: 2.26 });
    civicList.push({
      id: `${c.key}:notice-board`,
      kind: 'notice-board',
      label: `${snap.areaName} notice board`,
      areaName: snap.areaName,
      x: nbx,
      z: nbz,
    });

    // 2. Ruling faction banner pole
    if (flag || snap.factionName) {
      const [bpx, bpz] = besideRoad(anchor.x + 2.6, anchor.z + 1.8, 0.8, 0.8);
      const bpy = groundAt(bpx, bpz);
      const bpParts = buildProp('banner-pole', 0.8, 0.8, { ...DEFAULT_PROP_COLORS, ...(flag ? { flag } : {}) }, 1);
      added.push({
        id: `${c.key}:civic:banner:${snap.factionId ?? snap.areaId}`,
        kind: 'banner-pole',
        x: bpx,
        y: bpy,
        z: bpz,
        w: 0.8,
        d: 0.8,
        h: 4.5,
        parts: bpParts,
        solid: false,
      });
      civicList.push({
        id: `${c.key}:banner-pole`,
        kind: 'banner-pole',
        label: snap.factionName ? `${snap.factionName} banner` : `${snap.areaName} banner`,
        areaName: snap.areaName,
        x: bpx,
        z: bpz,
      });
    }

    // 3. Curfew beacon post
    if (snap.curfew === 'night') {
      const [lpx, lpz] = besideRoad(anchor.x + 3.8, anchor.z + 1.2, 0.5, 0.5);
      const lpy = groundAt(lpx, lpz);
      const tod = this.world.time % 1440;
      const lit = tod < 300 || tod >= 1350;
      const lpParts = buildProp('law-post', 0.5, 0.5, { ...DEFAULT_PROP_COLORS, ...(flag ? { flag } : {}) }, 1).map((p) =>
        p.glow && !lit ? { ...p, glow: false, c: '#78716c' } : p,
      );
      added.push({
        id: `${c.key}:civic:law-post:${lit ? 'lit' : 'dim'}`,
        kind: 'law-post',
        x: lpx,
        y: lpy,
        z: lpz,
        w: 0.5,
        d: 0.5,
        h: 3.14,
        parts: lpParts,
        solid: true,
        ...(lit ? {} : { unlit: true as const }),
      });
      addedSolids.push({ minX: lpx - 0.25, maxX: lpx + 0.25, minZ: lpz - 0.25, maxZ: lpz + 0.25, baseM: lpy, heightM: 3.14 });
      civicList.push({ id: `${c.key}:law-post`, kind: 'law-post', label: `${snap.areaName} curfew beacon`, areaName: snap.areaName, x: lpx, z: lpz });
    }

    // 4. Trade Pact market stall canopy
    if (snap.tradePacts > 0) {
      const [tsx, tsz] = besideRoad(anchor.x - 5.2, anchor.z + 2.2, 2.6, 1.4);
      const tsy = groundAt(tsx, tsz);
      const tsParts = buildProp('trade-stall', 2.6, 1.4, { ...DEFAULT_PROP_COLORS, ...(flag ? { flag } : {}) }, 1);
      added.push({
        id: `${c.key}:civic:trade-stall:${snap.tradePacts}`,
        kind: 'trade-stall',
        x: tsx,
        y: tsy,
        z: tsz,
        w: 2.6,
        d: 1.4,
        h: 2.45,
        parts: tsParts,
        solid: true,
      });
      addedSolids.push({ minX: tsx - 1.3, maxX: tsx + 1.3, minZ: tsz - 0.7, maxZ: tsz + 0.7, baseM: tsy, heightM: 2.45 });
      civicList.push({ id: `${c.key}:trade-stall`, kind: 'trade-stall', label: 'Trade pact market stall', areaName: snap.areaName, x: tsx, z: tsz });
    }

    // 5. Neglected street slabs when works = 'none'
    if (snap.works === 'none') {
      const slabs: [number, number, number, number][] = [
        [anchor.x - 1.2, anchor.z + 3.0, 1.4, 0.9],
        [anchor.x + 1.6, anchor.z + 3.4, 1.1, 0.8],
        [anchor.x - 3.6, anchor.z + 2.8, 1.2, 0.7],
      ];
      slabs.forEach(([sx, sz, sw, sd], idx) => {
        const sy = groundAt(sx, sz);
        added.push({
          id: `${c.key}:civic:neglect:${idx}`,
          kind: 'site',
          x: sx,
          y: sy,
          z: sz,
          w: sw,
          d: sd,
          h: 0.04,
          parts: [
            { s: 'box', x: 0, y: 0.01, z: 0, w: sw, h: 0.03, d: sd, c: '#4b5563' },
            { s: 'box', x: sw * 0.16, y: 0.025, z: 0.06, w: sw * 0.42, h: 0.02, d: sd * 0.35, c: '#374151' },
          ],
          solid: false,
        });
      });
    }

    return {
      ...c,
      objects: [...c.objects, ...added],
      solids: [...c.solids, ...addedSolids],
      civicProps: civicList,
    };
  }
  private withLaunchRockets(c: OutdoorChunk): OutdoorChunk {
    const hasBuiltPad = Object.values(housesOf(this.world)).some((h) => {
      if (h.buildingClass !== 'launch-pad') return false;
      const b = houseBox(h);
      return Math.floor(b.cx / CHUNK_METRES) === c.cx && Math.floor(b.cz / CHUNK_METRES) === c.cy;
    });
    if (hasBuiltPad) return c;
    const launchDoor = c.doors.find((d) => this.world.places[d.placeId]?.tags.includes('launch-site'));
    if (!launchDoor) return c;
    const spec = padRocketSpecFor(this.world, c.district, launchDoor.placeId, false);
    if (!spec) return c;
    const rx = launchDoor.x + 5.0;
    const rz = launchDoor.z - 2.6;
    const ry = c.land?.patch.at(rx, rz) ?? 0;
    const animating = launchAnim.isAnimatingVehicle(spec.vehicleId);
    const parts = rocketPadAssemblyParts(spec, animating || spec.phase === 'ascent' || spec.phase === 'transfer');
    const h = parts.reduce((m, p) => Math.max(m, p.y + p.h), 0);
    const m = missionOf(this.world);
    const id = `${c.key}:launch-rocket:${spec.vehicleId}:${spec.phase}:${spec.role}:${m?.stageIndex ?? 0}:${animating ? 'a' : 's'}`;
    const rocketObj: OutdoorObject = { id, kind: 'site', x: rx, y: ry, z: rz, w: 5.6, d: 5.6, h, parts, solid: true };
    const boxAabb: WorldAABB = { minX: rx - 2.6, maxX: rx + 2.6, minZ: rz - 2.6, maxZ: rz + 2.6, baseM: ry, heightM: h };
    const padEntry = { id: `${c.key}:pad`, x: rx, y: ry, z: rz, spec };
    return {
      ...c,
      objects: [...c.objects, rocketObj],
      solids: [...c.solids, boxAabb],
      launchPads: [...(c.launchPads ?? []), padEntry],
    };
  }
  /** What is too large for a street and has ground of its own. */
  private withHalls(c: OutdoorChunk): OutdoorChunk {
    const halls = worldMapChunkDb.getChunk(this.world, c.cx, c.cy).halls;
    if (!halls?.length) return c;
    const built = halls.map((h) => {
      const [x, z] = [(c.cx * WORLD_CHUNK_SIZE + h.x) * METRES_PER_UNIT, (c.cy * WORLD_CHUNK_SIZE + h.y) * METRES_PER_UNIT];
      const y = c.land?.patch.at(x, z) ?? 0;
      return this.buildWorkBuilding(
        c,
        `${c.key}:hall:${h.id}`,
        x,
        z,
        y,
        'civic',
        h.kind,
        h.name,
        h.w * METRES_PER_UNIT,
        h.h * METRES_PER_UNIT,
        h.storeys,
        [],
        h.archetype,
      );
    });
    const under = (o: OutdoorObject) =>
      built.some(({ obj: b }) => Math.abs(o.x - b.x) < (o.w + b.w) / 2 + 0.6 && Math.abs(o.z - b.z) < (o.d + b.d) / 2 + 0.6);
    return {
      ...c,
      objects: [...c.objects.filter((o) => !under(o)), ...built.map((b) => b.obj)],
      solids: [...c.solids, ...built.flatMap((b) => b.solids)],
    };
  }
  /**
   * Place walkable Triad iconic landmark archetypes (`city`, `stone-hearth`, `aldermere`)
   * using `findLandmarkLot` so roads, rail corridors, parks, and existing buildings never collide.
   * Pure deterministic — zero `game.rng` mutation.
   */
  private withDistrictLandmarks(c: OutdoorChunk): OutdoorChunk {
    if (!c.district || c.deck || !c.doors.length) return c;
    const d = c.district;
    type Spec = {
      suffix: string;
      label: string;
      category: BuildingCategory;
      placeKind: string;
      archetype: BuildingArchetypeId;
      size: BigBuilding;
      anchorX?: number;
      anchorZ?: number;
    };
    const ox = c.cx * CHUNK_METRES;
    const oz = c.cy * CHUNK_METRES;
    const specs: Spec[] = [];
    if (d === 'oldtown') {
      specs.push({
        suffix: 'mansion',
        label: 'Alder Courtyard Mansion',
        category: 'home',
        placeKind: 'mansion',
        archetype: 'courtyard-mansion',
        size: 'mansion',
        anchorX: ox + 52,
        anchorZ: oz + 64,
      });
    } else if (d === 'riverside') {
      specs.push({
        suffix: 'theatre',
        label: 'Linden Grand Theatre & Casino',
        category: 'venue',
        placeKind: 'casino',
        archetype: 'casino-theatre',
        size: 'theatre',
        anchorX: ox + 136,
        anchorZ: oz + 70,
      });
    } else if (d === 'eastfield') {
      if (!c.objects.some((o) => o.blueprint?.archetype === 'clear-span-factory')) {
        specs.push({
          suffix: 'factory',
          label: 'Eastfield Clear-Span Works',
          category: 'industry',
          placeKind: 'factory',
          archetype: 'clear-span-factory',
          size: 'factory',
          anchorX: ox + 128,
          anchorZ: oz + 124,
        });
      }
    } else if (d === 'riverbend') {
      specs.push(
        {
          suffix: 'lodge',
          label: 'Council Longhouse',
          category: 'civic',
          placeKind: 'council-lodge',
          archetype: 'council-lodge',
          size: 'lodge',
          anchorX: ox + 64,
          anchorZ: oz + 64,
        },
        {
          suffix: 'cavern',
          label: 'Riverbend Cavern Mouth',
          category: 'civic',
          placeKind: 'cavern-entrance',
          archetype: 'cavern-entrance',
          size: 'cavern',
          anchorX: ox + 148,
          anchorZ: oz + 54,
        },
      );
    } else if (d === 'castle-hill') {
      specs.push({
        suffix: 'watchtower',
        label: 'Bailey Watchtower',
        category: 'civic',
        placeKind: 'watchtower',
        archetype: 'watchtower',
        size: 'watchtower',
        anchorX: ox + 136,
        anchorZ: oz + 70,
      });
    } else if (d === 'market-ward') {
      specs.push({
        suffix: 'guildhall',
        label: 'Aldermere Guildhall',
        category: 'civic',
        placeKind: 'guildhall',
        archetype: 'guildhall',
        size: 'guildhall',
        anchorX: ox + 132,
        anchorZ: oz + 124,
      });
    }
    if (!specs.length) return c;
    let objects = c.objects;
    let solids = c.solids;
    let added = false;
    for (const sp of specs) {
      const [ax, az] = [sp.anchorX ?? ox + 96, sp.anchorZ ?? oz + 96];
      const lmTrad = this.traditionFor(d);
      const lmScale = isStandardTradition(lmTrad) ? 1 : Math.max(0.8, Math.min(1.25, architectureForTradition(lmTrad).storeyHeightM / 2.8));
      const lot = trueSizes(sp.size, districtKitOf(this.world, d)?.id, lmScale)
        .map((size) => () => {
          const at = this.findLandmarkLot(c, solids, objects, ax, az, size.w, size.d, 2.2);
          return at && { ...size, ...at };
        })
        .reduce<(TrueSize & { x: number; z: number }) | null>((found, look) => found ?? look(), null);
      if (!lot) continue;
      const ly = c.land?.patch.at(lot.x, lot.z) ?? 0;
      const id = `${c.key}:landmark:${sp.suffix}`;
      const built = this.buildWorkBuilding(c, id, lot.x, lot.z, ly, sp.category, sp.placeKind, sp.label, lot.w, lot.d, lot.storeys, [], sp.archetype);
      objects = [...objects, built.obj];
      solids = [...solids, ...built.solids];
      added = true;
    }
    return added ? { ...c, objects, solids } : c;
  }
  /**
   * A building with what its people have standing in it, the way they have arranged it. Looked up when somebody looks inside, so that a
   * piece that is moved, changed or packed up shows at once; until then it is the same interior, and stays drawn.
   */
  private readonly ownBuilt = new Map<string, { key: string; plain: unknown; made: ModularInteriorResult }>();
  private readonly livedIn = new WeakMap<OutdoorObject, OutdoorObject>();
  private lived(o: OutdoorObject): OutdoorObject {
    const known = this.livedIn.get(o);
    if (known) return known;
    const [plain, place, { stampAt, belongings }] = [o.lod?.interiorBuilder, o.placeId, this.houseBook];
    if (!plain || !place || !stampAt || !belongings) return o;
    const interiorBuilder = (): ModularInteriorResult => {
      const key = stampAt(place);
      if (!key) return plain();
      const known = this.ownBuilt.get(o.id);
      if (known?.key === key && known.plain === plain) return known.made;
      const made = cleared(plain(belongings(place, o.blueprint?.kit === 'modern' ? null : o.blueprint?.kit)), goneNow(this.world, place));
      this.ownBuilt.set(o.id, { key, plain, made });
      return made;
    };
    const as = { ...o, lod: { ...o.lod!, interiorBuilder } };
    this.livedIn.set(o, as);
    return as;
  }
  private asCut(all: OutdoorChunk): OutdoorChunk {
    const { look } = this;
    const whole = this.away.size ? { ...all, ...this.withoutPushed(all) } : all;
    const housed = withHouses(
      this.world,
      whole,
      this.houseBook,
      (o) => (look ? seasonalParts(o.kind, o.id, o.parts, look) : o.parts),
      this.openedDoors,
      this.getInteriorMode(),
      this.insideHouses,
    );
    // Whatever is largest chooses its ground first; the smaller buildings fit in round it.
    const built = this.withHalls(
      this.withBarnsAndCaravans(
        this.withCeremonies(
          this.withJusticeProps(
            this.withOwnedBusinesses(
              this.withTownGatherings(
                this.withSanitationSites(
                  this.withVehicleWorkshops(
                    this.withIndustrySites(
                      this.withBuildingHazards(this.withCivicStreets(this.withDistrictLandmarks(this.withLaunchRockets(housed)))),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    // No puddle under a roof that came after the rain was laid out.
    const had = new Set(all.objects);
    const roofs = built.objects.filter((o) => o.kind === 'building' && !had.has(o));
    const under = (p: Puddle) => roofs.some((o) => Math.abs(o.x - p.x) < o.w / 2 && Math.abs(o.z - p.z) < o.d / 2);
    const dry = built.puddles.some(under) ? { ...built, puddles: built.puddles.filter((p) => !under(p)) } : built;
    const c = { ...dry, objects: dry.objects.map((o) => this.lived(o)) };
    const cut = this.timber ?? {};
    const broken = this.broken ?? {};
    const hurt = (o: OutdoorObject) => ((o.solid || o.kind === 'building') && !isTree(o) ? broken[spotId(o.x, o.z)] : undefined);
    const gone = c.objects.filter((o) => (isTree(o) && cut[treeId(o.x, o.z)]) || (THINGS.has(o.kind) && hurt(o)));
    const from = this.gathered ?? {};
    const lost = (o: OutdoorObject) => {
      const p = o.plant && from[patchId(o.x, o.z)];
      return p && p.kind === o.plant!.id ? p : undefined;
    };
    const terrainHoles: { x0: number; z0: number; x1: number; z1: number }[] = [];
    if (hasTerrainEditsInChunk(this.world, c.cx, c.cy)) {
      const chDeltas = terrainChunkDeltasOf(this.world, c.cx, c.cy);
      if (chDeltas) {
        const ox = c.cx * TERRAIN_CHUNK_METRES;
        const oz = c.cy * TERRAIN_CHUNK_METRES;
        for (const [k, delta] of Object.entries(chDeltas)) {
          const parsed = parseTerrainCellKey(k);
          if (!parsed || parsed.layer !== 0 || delta.depthMm >= -50) continue;
          const x0 = ox + parsed.gx * TERRAIN_CELL_M;
          const z0 = oz + parsed.gz * TERRAIN_CELL_M;
          terrainHoles.push({ x0, z0, x1: x0 + TERRAIN_CELL_M, z1: z0 + TERRAIN_CELL_M });
        }
      }
    }
    if (!gone.length && !c.objects.some((o) => hurt(o) || lost(o))) {
      return this.wired(terrainHoles.length ? { ...c, terrainHoles } : c);
    }
    const old = districtKitOf(this.world, c.district)?.id === 'medieval';
    const broke = (o: OutdoorObject): OutdoorObject => {
      const p = lost(o);
      if (p) return { ...o, id: `${o.id}!${p.at}`, parts: grownAs(o, p.all ? 0 : 0.5) };
      const b = hurt(o);
      if (!b || b.what === 'tree') return o;
      const parts = brokenParts(o.kind, o.parts, b, o, this.covered.has(b.id), old);
      return {
        ...o,
        id: `${o.id}!${b.at}`,
        parts,
        h: o.kind === 'building' ? o.h : parts.reduce((m, p) => Math.max(m, p.y + p.h), 0.1),
        ...(THINGS.has(o.kind) ? { solid: false } : {}),
      };
    };
    const trunk = (b: WorldAABB) => gone.some((o) => Math.abs((b.minX + b.maxX) / 2 - o.x) < 0.01 && Math.abs((b.minZ + b.maxZ) / 2 - o.z) < 0.01);
    return this.wired({
      ...c,
      ...(terrainHoles.length ? { terrainHoles } : {}),
      objects: c.objects.filter((o) => !isTree(o) || !gone.includes(o)).map(broke),
      solids: c.solids.filter((b) => !trunk(b)),
    });
  }
  /** With the lights that are on, the wires that are up, and the gas valves/leaks. */
  private wired(c: OutdoorChunk): OutdoorChunk {
    return asGassed(this.world, asPiped(this.world, asPowered(this.world, relit(c, this.world))));
  }
  private lampsCounted: string | null = null;
  private lampsMainsRef: unknown = undefined;
  private readonly looks = new Map<string, string>();
  /** Goes up whenever the water under the streets does something they show. */
  wetness = 0;
  /** The power, water or gas has gone or come back, somebody has lit a lamp, or a line is down: only the streets it shows in change. */
  private checkPower(): void {
    const {
      mains,
      power,
      taps,
      water,
      sanitation,
      gas,
      gasNet,
      civicStreets,
      civicJustice,
      buildingIncidents,
      industry,
      businesses,
      caravans,
      husbandry,
      households,
      townLife,
      terrainDeltas,
    } = this.world.flags;
    // What burns until a certain time goes out by itself.
    const now = [
      mains,
      power,
      taps,
      water,
      sanitation,
      gas,
      gasNet,
      civicStreets,
      civicJustice,
      buildingIncidents,
      industry,
      businesses,
      caravans,
      husbandry,
      households,
      townLife,
      terrainDeltas,
      Math.floor(this.world.time / 15),
    ];
    if (now.every((v, i) => v === this.electric[i])) return;
    this.electric = now;
    for (const [key, c] of this.whole) {
      const look = this.lookAt(c);
      if (look === this.looks.get(key)) continue;
      this.looks.set(key, look);
      this.wetness++;
      if (this.chunks.has(key)) this.chunks.set(key, this.asCut(c));
    }
  }
  private lookAt = (c: OutdoorChunk) => {
    const snap = civicStreetOf(this.world, c.district);
    const tod = this.world.time % 1440;
    const curfewLit = snap?.curfew === 'night' && (tod < 300 || tod >= 1350) ? 'lit' : 'dim';
    const civicKey = snap ? `${snap.works}:${snap.curfew}:${curfewLit}:${snap.tradePacts}:${snap.factionColor?.main ?? ''}` : '';
    const incKey = c.doors
      .map((d) => {
        const inc = incidentAt(this.world, d.placeId);
        return inc
          ? `${d.placeId}:${inc.fire ?? 0}:${inc.charred ?? 0}:${inc.damp ?? 0}:${inc.gutterBlocked ? 1 : 0}:${inc.brigade ? (this.world.time >= inc.brigade.arrivesAt ? 's' : 'e') : ''}`
          : '';
      })
      .filter(Boolean)
      .join(',');
    const indKey = c.district
      ? facilitiesOf(this.world)
          .filter((f) => f.district === c.district)
          .map((f) => `${f.id}:${f.status}:${f.era}`)
          .join(',')
      : '';
    const g = townLifeOf(this.world).activeGathering;
    const gatherKey = g && g.district === c.district ? `${g.kind}:${g.day}` : '';
    const bizKey = businessesOf(this.world)
      .filter((b) => b.district === c.district)
      .map((b) => `${b.id}:${b.open ? 1 : 0}:${b.staff.length}`)
      .join(',');
    const cerKey = Object.values(householdsStateOf(this.world).byHome)
      .filter((h) => h.engagement?.active && h.engagement.ceremonyVenueId)
      .map((h) => `${h.homeId}:${h.engagement!.ceremonyVenueId}:${h.engagement!.ceremonyDay ?? 0}`)
      .join(',');
    const ecoKey = `${paddocksOf(this.world).filter((p) => p.district === c.district).length}:${activeCaravansOf(this.world).filter((v) => v.toDistrict === c.district && v.status !== 'docked').length}`;
    const terrKey = this.world.flags.terrainDeltas ? terrainChunkSignature(this.world, c.cx, c.cy) : '';
    return `${powerLook(this.world, c)}/${waterLook(this.world, c)}/${gasLook(this.world, c)}/${civicKey}/${incKey}/${indKey}/${gatherKey}/${bizKey}/${cerKey}/${ecoKey}/${terrKey}`;
  };
  /** A tree as it stood before anybody touched it. */
  untouched(id: string): OutdoorObject | undefined {
    const [x, z] = id.split(':').map((v) => Number(v) / 10) as [number, number];
    this.chunkAt(x, z);
    return this.whole
      .get(this.key(Math.floor(x / CHUNK_METRES), Math.floor(z / CHUNK_METRES)))
      ?.objects.find((o) => isTree(o) && treeId(o.x, o.z) === id);
  }

  private key(cx: number, cy: number) {
    return `${cx}:${cy}`;
  }

  chunk(cx: number, cy: number): OutdoorChunk {
    const key = this.key(cx, cy);
    let c = this.chunks.get(key);
    if (!c) {
      const map = (x: number, y: number) => worldMapChunkDb.getChunk(this.world, x, y);
      const patch = landPatch(cx, cy, map);
      const chunkData = map(cx, cy);
      const isOffworldChunk = ['lunar', 'martian', 'fey', 'station', 'otherworld'].includes(chunkData.kit ?? '');
      c = buildOutdoorChunk(
        chunkData,
        patch,
        this.linesOn(chunkData, patch, map),
        lampsIn(this.world, chunkData.districtId),
        this.pipesOn(chunkData, patch, map),
        this.gasOn(chunkData, patch, map),
        typeof this.world.flags.techAge === 'string' ? this.world.flags.techAge : undefined,
        (placeId) => {
          const pl = this.world.places[placeId];
          if (!pl) return undefined;
          const allRooms = pl.rooms?.length ? pl.rooms : roomsOfPlace(pl);
          const nonRoof = allRooms.filter((r) => !r.tags?.includes('roof'));
          const hasUpperRoofRoom = allRooms.some((r) => r.tags?.includes('roof') && (r.level ?? 0) > 0);
          const rms = hasUpperRoofRoom ? allRooms : nonRoof;
          if (!rms.length) return undefined;
          return rms.map((r, idx) => ({
            id: r.id,
            name: r.name,
            kind: r.kind,
            storey: typeof r.level === 'number' ? r.level : idx >= 2 && rms.length >= 4 ? 1 : 0,
            purposeTags: [r.kind],
          }));
        },
        (placeId) => {
          const trad = this.traditionFor(chunkData.districtId, placeId);
          return isStandardTradition(trad)
            ? undefined
            : {
                id: trad.id,
                architecture: architectureForTradition(trad),
                acceptedFits: trad.acceptedFits,
                ...(trad.inclusive ? { inclusive: true } : {}),
              };
        },
      );
      if (this.look && !isOffworldChunk) {
        const { look } = this;
        c.season = look.season;
        seasonalGround(c.ground, look);
        // Under snow only what stands taller shows.
        if (look.snow) for (const p of c.ground) delete p.turf;
        for (const o of c.objects) {
          o.parts = seasonalParts(o.kind, o.id, o.parts, look);
          const leaves = shedsAt(o.kind, o.parts, look);
          if (leaves) o.sheds = leaves;
        }
      }
      for (const o of c.objects) {
        const h = o.habitat ? hashed(o.id) : 0;
        // Not every bush has something on it.
        if (!o.habitat || (o.kind === 'bush' && speck(h, 11) > 0.45)) continue;
        const plant = plantAt(this.plants, o.habitat, this.look?.season, speck(h, 7), o.kind === 'bush');
        if (!plant || (this.look?.snow && !plant.bush)) continue;
        o.plant = plant;
        o.bare = o.parts;
        o.parts = grownAs(o, 1);
        if (!plant.bush) o.h = plant.look.h;
      }
      this.whole.set(key, c);
      this.looks.set(key, this.lookAt(c));
      this.sites.set(key, houseLook(this.world, cx, cy, this.getInteriorMode()));
      this.gathered ??= picked(this.world);
      this.timber ??= cutTrees(this.world);
      this.broken ??= brokenThings(this.world);
      c = this.asCut(c);
      this.chunks.set(key, c);
    }
    return c;
  }

  private gasOn(chunk: WorldMapChunk, patch: LandPatch | null, map: (x: number, y: number) => WorldMapChunk) {
    const era = gasEraOf(this.world);
    const net = gasNetOf(this.world, chunk.districtId);
    const gas = worldMapChunkDb.gas(this.world);
    if (!net && !gas.things.length && era !== 'coal-gas') return null;
    const street = net && !net.inside && net.districts.includes(chunk.districtId!);
    return { map: gas, net: street ? net : null, era, height: this.heights(chunk, patch, map) };
  }
  private pipesOn(chunk: WorldMapChunk, patch: LandPatch | null, map: (x: number, y: number) => WorldMapChunk) {
    const net = waterNetOf(this.world, chunk.districtId);
    const water = worldMapChunkDb.water(this.world);
    if (!net && !water.things.length) return null;
    // Only modern streets have anything let into them.
    const street = net && !net.inside && net.works.powered && net.districts.includes(chunk.districtId!);
    return { map: water, net: street ? net : null, height: this.heights(chunk, patch, map) };
  }
  private linesOn(chunk: WorldMapChunk, patch: LandPatch | null, map: (x: number, y: number) => WorldMapChunk) {
    // First Industrial Revolution (pre-electric) uses coal-gas street lamps with zero overhead electric/telegraph poles.
    if (chunk.kit === 'industrial' && this.world.flags.techAge !== 'electric') return null;
    const grid = gridOf(this.world, chunk.districtId);
    const power = worldMapChunkDb.power(this.world);
    const era = telecomEraOf(this.world);
    const overheadPower = !!grid && !grid.inside && !grid.buried?.includes(chunk.districtId!);
    if (!grid && !power.pylons.length && era !== 'telegraph') return null;
    return {
      map: power,
      masts: this.world.mods.some((m) => m.id === 'phone') && era !== 'telegraph',
      overhead: overheadPower || (era === 'telegraph' && chunk.curated),
      era,
      height: this.heights(chunk, patch, map),
    };
  }
  /** How high the ground is about a tile. The far end of a wire may stand on the next one. */
  private heights(chunk: WorldMapChunk, patch: LandPatch | null, map: (x: number, y: number) => WorldMapChunk) {
    const patches = new Map([[this.key(chunk.cx, chunk.cy), patch]]);
    return (x: number, z: number) => {
      const [cx, cy] = [Math.floor(x / CHUNK_METRES), Math.floor(z / CHUNK_METRES)];
      const key = this.key(cx, cy);
      if (!patches.has(key)) patches.set(key, landPatch(cx, cy, map));
      return patches.get(key)?.at(x, z) ?? 0;
    };
  }

  chunkAt(x: number, z: number): OutdoorChunk {
    return this.chunk(Math.floor(x / CHUNK_METRES), Math.floor(z / CHUNK_METRES));
  }

  /** What is ready to be looked at. Asking for this never builds more. */
  built(): Iterable<OutdoorChunk> {
    return this.chunks.values();
  }

  /** Read-only access to the backing `World` state (e.g. for sparse terrain delta meshing). */
  getWorld(): World {
    return this.world;
  }

  /** Procedural base ground elevation before sparse `world.terrain.edit` deltas. */
  baseGroundAt(x: number, z: number): number {
    return this.chunkAt(x, z).land?.patch.at(x, z) ?? 0;
  }

  /** How high the ground is at a point, including sparse `world.terrain.edit` surface offsets. */
  groundAt(x: number, z: number): number {
    const base = this.baseGroundAt(x, z);
    if (!this.world.flags.terrainDeltas) return base;
    const off = terrainSurfaceOffsetAt(this.world, x, z);
    return off ? base + off : base;
  }

  /** Underground excavation state when standing below surface inside a pit, shaft, or tunnel. */
  isUnderground(x: number, z: number, feetY: number): { layer: number; depthM: number; shored: boolean; ceilingY: number | null } | null {
    if (!this.world.flags.terrainDeltas) return null;
    const base = this.baseGroundAt(x, z);
    const hit = undergroundFloorAt(this.world, x, z, base, feetY);
    if (hit) {
      return {
        layer: hit.layer,
        depthM: Math.max(0, base - hit.floorY),
        shored: !!hit.cell.shored,
        ceilingY: hit.ceilingY,
      };
    }
    const surfOff = terrainSurfaceOffsetAt(this.world, x, z);
    if (surfOff <= -0.5 && feetY <= base - 0.35) {
      return { layer: 0, depthM: -surfOff, shored: false, ceilingY: null };
    }
    return null;
  }

  /** What the countryside at a point is called; null among the streets. */
  areaAt(x: number, z: number): string | null {
    const c = this.chunkAt(x, z);
    // A power station is laid out like a street, but it isn't part of town.
    return c.town && !c.works ? null : c.title.replace(/ · Hwy.*$| \(.*\)$/, '');
  }

  /** Where a line of sight meets the ground, if it does within `reach` metres. */
  sightedGround(from: WorldVec3, along: WorldVec3, reach = 160): { x: number; z: number } | null {
    const at = (t: number) => ({ x: from.x + along.x * t, y: from.y + along.y * t, z: from.z + along.z * t });
    const under = (t: number) => {
      const p = at(t);
      return p.y <= this.groundAt(p.x, p.z);
    };
    for (let t = 0; t < reach; t += 0.75) {
      if (!under(t + 0.75)) continue;
      let [lo, hi] = [t, t + 0.75];
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (under(mid)) hi = mid;
        else lo = mid;
      }
      return at(hi);
    }
    return null;
  }

  /** Get one more chunk ready around a point, so walking or zooming out never has to make several at once. */
  warm(x: number, z: number, rangeM: number): void {
    let [best, gap] = [null as [number, number] | null, Infinity];
    for (let cy = Math.floor((z - rangeM) / CHUNK_METRES); cy <= Math.floor((z + rangeM) / CHUNK_METRES); cy++)
      for (let cx = Math.floor((x - rangeM) / CHUNK_METRES); cx <= Math.floor((x + rangeM) / CHUNK_METRES); cx++) {
        const d = Math.hypot((cx + 0.5) * CHUNK_METRES - x, (cy + 0.5) * CHUNK_METRES - z);
        if (d < gap && !this.chunks.has(this.key(cx, cy))) [best, gap] = [[cx, cy], d];
      }
    if (best) this.chunk(...best);
  }

  /** Chunks overlapping a square around a point, nearest first. */
  near(x: number, z: number, rangeM: number): OutdoorChunk[] {
    const out: OutdoorChunk[] = [];
    for (let cy = Math.floor((z - rangeM) / CHUNK_METRES); cy <= Math.floor((z + rangeM) / CHUNK_METRES); cy++)
      for (let cx = Math.floor((x - rangeM) / CHUNK_METRES); cx <= Math.floor((x + rangeM) / CHUNK_METRES); cx++) out.push(this.chunk(cx, cy));
    const dist = (c: OutdoorChunk) => Math.hypot((c.cx + 0.5) * CHUNK_METRES - x, (c.cy + 0.5) * CHUNK_METRES - z);
    return out.sort((a, b) => dist(a) - dist(b));
  }

  doorsNear(x: number, z: number, rangeM: number): OutdoorDoor[] {
    return this.near(x, z, rangeM)
      .flatMap((c) => c.doors)
      .filter((d) => Math.hypot(d.x - x, d.z - z) <= rangeM)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }

  doorOf(placeId: string): OutdoorDoor | null {
    const pos = worldMapChunkDb.placeWorldCoords(this.world, placeId);
    return pos ? (this.chunk(pos.cx, pos.cy).doors.find((d) => d.placeId === placeId) ?? null) : null;
  }

  /** Somewhere to stand on the flat part of a building's roof, or null when it has none. */
  roofOf(placeId: string): { x: number; z: number; up: number } | null {
    const pos = worldMapChunkDb.placeWorldCoords(this.world, placeId);
    const b = pos && this.chunk(pos.cx, pos.cy).objects.find((o) => o.kind === 'building' && o.placeId === placeId);
    if (!b) return null;
    const top = (x: number, z: number) => Math.round(this.floorAt(x, z, 200) * 10) / 10;
    const flat = new Map<number, { x: number; z: number }[]>();
    for (let x = b.x - b.w / 2 + 1; x <= b.x + b.w / 2 - 1; x += 0.5)
      for (let z = b.z - b.d / 2 + 1; z <= b.z + b.d / 2 - 1; z += 0.5) {
        const y = top(x, z);
        if (y - this.groundAt(x, z) < 2.5 || this.blocked(x, z, 0.4, y)) continue;
        if (top(x - 0.7, z) !== y || top(x + 0.7, z) !== y || top(x, z - 0.7) !== y || top(x, z + 0.7) !== y) continue;
        flat.set(y, [...(flat.get(y) ?? []), { x, z }]);
      }
    // The widest level, in the middle of it.
    const [y, spots] = [...flat].sort((p, q) => q[1].length - p[1].length)[0] ?? [0, []];
    const far = (p: { x: number; z: number }) => Math.hypot(p.x - b.x, p.z - b.z);
    const at = spots.sort((p, q) => far(p) - far(q))[0];
    return at ? { ...at, up: y - this.groundAt(at.x, at.z) } : null;
  }

  /** The highest thing under a point that feet at `feet` could stand on: the ground, an underground floor, a rock, a roof, the bottom of a lake. */
  floorAt(x: number, z: number, feet: number): number {
    if (this.world.flags.terrainDeltas) {
      const base = this.baseGroundAt(x, z);
      const ug = undergroundFloorAt(this.world, x, z, base, feet);
      if (ug && feet < base - 1.0 && ug.floorY <= feet + STEP_UP) return ug.floorY;
    }
    const ground = this.groundAt(x, z);
    let best = ground - this.sinkAt(x, z);
    const check = (b: WorldAABB) => {
      if (x < b.minX - 0.1 || x > b.maxX + 0.1 || z < b.minZ - 0.1 || z > b.maxZ + 0.1) return false;
      const top = topOf(b, x, z, ground);
      if (top > best && top <= feet + STEP_UP) best = top;
      return false;
    };
    this.forEachChunkNear(x, z, 0.3, (c) => {
      this.spatialOf(c).solids.queryAABB(x - 0.1, x + 0.1, z - 0.1, z + 0.1, check);
      this.forEachModularInteriorSolid(c, x, z, 0.25, check);
    });
    return best;
  }

  /** Somewhere on the apron kept for whoever has an aircraft of their own; the `nth` of them. */
  bayNear(x: number, z: number, nth: number): { x: number; z: number } | null {
    const bays = this.near(x, z, 120).flatMap((c) => c.moorings.filter((m) => m.what === 'bay'));
    return bays[nth % (bays.length || 1)] ?? null;
  }
  /** The highest thing within `radius` of a point, whether anyone could stand on it or not. */
  topOver(x: number, z: number, radius: number): number {
    const ground = this.groundAt(x, z);
    let best = ground;
    const over = (b: WorldAABB) => {
      if (x < b.minX - radius || x > b.maxX + radius || z < b.minZ - radius || z > b.maxZ + radius) return false;
      best = Math.max(best, topOf(b, Math.max(b.minX, Math.min(b.maxX, x)), Math.max(b.minZ, Math.min(b.maxZ, z)), ground));
      return false;
    };
    this.parked.forEach(over);
    this.traffic.forEach(over);
    this.forEachChunkNear(x, z, radius + 0.1, (c) => {
      this.spatialOf(c).solids.queryAABB(x - radius, x + radius, z - radius, z + radius, over);
      this.forEachModularInteriorSolid(c, x, z, radius + 0.1, over);
    });
    return best;
  }
  /** Why something `long` metres from end to end can't come down there, or null. */
  noLanding(x: number, z: number, yawRad: number, radius: number, long: number): string | null {
    if (this.overWater(x, z)) return 'Not on the water.';
    if (this.isVoid(x, z)) return 'There is nothing to come down on.';
    if (this.blocked(x, z, radius)) return "There isn't room to come down here.";
    const [s, c] = [(Math.sin(yawRad) * long) / 2, (Math.cos(yawRad) * long) / 2];
    const at = [this.groundAt(x + s, z + c), this.groundAt(x - s, z - c), this.groundAt(x + c, z - s), this.groundAt(x - c, z + s)];
    return Math.max(...at) - Math.min(...at) > long * 0.22 ? 'Too steep to come down here.' : null;
  }

  /** Whether there is only water below: nowhere to come down. */
  overWater(x: number, z: number): boolean {
    const c = this.chunkAt(x, z);
    return inWater(c.water, x, z, 0.1) && !this.bridged(c, x, z);
  }
  /** Whether something is already there: a road, water, a doorway, or anything standing about, even flowers. */
  inUse(x: number, z: number, within: number): boolean {
    return this.near(x, z, within + 6).some(
      (c) =>
        c.onWay(x, z, within) ||
        inWater(c.water, x, z, within + 0.5) ||
        c.doors.some((d) => !d.openAir && Math.abs(d.x - x) < 1.6 + within && Math.abs(d.z - z) < 2 + within) ||
        c.objects.some((o) => Math.abs(o.x - x) < o.w / 2 + within && Math.abs(o.z - z) < o.d / 2 + within),
    );
  }
  /** The first street wire between two points, and where. */
  wireAcross(a: { x: number; z: number }, b: { x: number; z: number }): { ref: string; x: number; z: number; far: number } | null {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    let best: { ref: string; x: number; z: number; far: number } | null = null;
    for (const c of this.near(a.x, a.z, 24))
      for (const { strung: s } of c.objects) {
        if (s?.a.kind !== 'pole') continue;
        const [ex, ez] = [s.b.x - s.a.x, s.b.z - s.a.z];
        const turn = dx * ez - dz * ex;
        if (Math.abs(turn) < 1e-6) continue;
        const [k, along] = [((s.a.x - a.x) * ez - (s.a.z - a.z) * ex) / turn, ((s.a.x - a.x) * dz - (s.a.z - a.z) * dx) / turn];
        if (k < 0 || k > 1 || along < 0 || along > 1) continue;
        const far = k * Math.hypot(dx, dz);
        if (!best || far < best.far) best = { ref: s.line, x: a.x + dx * k, z: a.z + dz * k, far };
      }
    return best;
  }
  /** What something falling here would come down on: null for wild ground, and 'stop' for what no tree should land on. */
  landingOn(x: number, z: number): Pick<TreeHit, 'what' | 'x' | 'z' | 'ref' | 'place' | 'up'> | 'stop' | null {
    const over = (b: WorldAABB, by: number) => x > b.minX - by && x < b.maxX + by && z > b.minZ - by && z < b.maxZ + by;
    const box = this.parked.find((b) => (b.heightM ?? 1) > 0.5 && over(b, 0.3));
    if (box && !box.ref) return 'stop';
    if (box) return { what: 'mine', x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2, ref: box.ref!, up: 0.95 };
    const chunks = this.near(x, z, 8);
    if (chunks.some((c) => inWater(c.water, x, z, 0.3))) return 'stop';
    const under = chunks.flatMap((c) =>
      // A pole goes over with its wires.
      c.objects.filter(
        (o) =>
          (o.solid || o.kind === 'building') &&
          !isTree(o) &&
          o.kind !== 'power-pole' &&
          Math.abs(o.x - x) < o.w / 2 + 0.3 &&
          Math.abs(o.z - z) < o.d / 2 + 0.3,
      ),
    );
    if (under.some((o) => o.kind !== 'building' && o.kind !== 'car' && !THINGS.has(o.kind))) return 'stop';
    const house = under.find((o) => o.kind === 'building');
    if (house) {
      const up =
        Math.max(...chunks.flatMap((c) => c.solids.filter((b) => over(b, 0.3)).map((b) => topOf(b, x, z, house.y) - house.y)), 0) || house.h * 0.6;
      return { what: 'roof', x: house.x, z: house.z, up, ...(house.placeId ? { place: house.placeId } : {}) };
    }
    const thing = under.find((o) => o.kind === 'car') ?? under[0];
    if (thing)
      return {
        what: thing.kind === 'car' ? 'car' : 'thing',
        x: thing.x,
        z: thing.z,
        up: thing.kind === 'car' ? 0.95 : 0.3,
        ...(thing.kind === 'car' ? {} : { ref: thing.kind }),
      };
    const way = chunks.map((c) => c.wayAt(x, z)).find(Boolean);
    if (way) return { what: 'road', x, z, up: 0, ...(way === 'road' ? {} : { ref: way }) };
    return chunks.some((c) => c.onWay(x, z, 0)) ? 'stop' : null;
  }
  /** Over the water on a bridge or a jetty. */
  private bridged(c: OutdoorChunk, x: number, z: number, within = 0): boolean {
    return (
      (!!c.water.river && c.bridges.some((b) => Math.abs(x - b.x) < b.half - within)) ||
      c.piers.some((g) => Math.abs(x - g.x) < g.w / 2 && Math.abs(z - g.z) < g.d / 2)
    );
  }

  /** Whether any part of someone that wide would be over the edge of a deck, with nothing below. */
  adrift(x: number, z: number, radius = 0): boolean {
    if (!this.chunkAt(x, z).deck) return false;
    const held = (px: number, pz: number) =>
      this.near(px, pz, 0.01).some((c) => !c.deck || c.deck.some((r) => Math.abs(px - r.x) <= r.w / 2 && Math.abs(pz - r.z) <= r.d / 2));
    return [-radius, radius].some((a) => [-radius, radius].some((b) => !held(x + a, z + b)));
  }

  /** Whether there is nothing at all there: no ground, no deck, and no way down. */
  isVoid(x: number, z: number): boolean {
    return this.chunkAt(x, z).deck?.length === 0;
  }
  private readonly hulls = new WeakMap<OutdoorChunk, WorldAABB[]>();
  /** What is solid in open space, piece by piece, with room above and below each of them. */
  private hull(c: OutdoorChunk): WorldAABB[] {
    let all = this.hulls.get(c);
    if (!all) {
      all = c.objects
        .filter((o) => o.solid)
        .flatMap((o) =>
          o.parts
            .filter((p) => Math.min(p.w, p.d) > 0.25 && p.h > 0.12)
            .map((p) => {
              // A ball reaches its full width only in the middle.
              const [w, d] = p.s === 'ball' ? [p.w * 0.84, p.d * 0.84] : [p.w, p.d];
              return {
                minX: o.x + p.x - w / 2,
                maxX: o.x + p.x + w / 2,
                minZ: o.z + p.z - d / 2,
                maxZ: o.z + p.z + d / 2,
                baseM: o.y + p.y,
                heightM: p.h,
              };
            }),
        );
      this.hulls.set(c, all);
    }
    return all;
  }

  /** How deep the water is at a point; 0 on land, a bridge or a jetty. */
  depthAt(x: number, z: number): number {
    const c = this.chunkAt(x, z);
    const depth = depthOf(c.water, x, z);
    return depth > 0 && this.bridged(c, x, z) ? 0 : depth;
  }

  private readonly seabeds = new WeakMap<OutdoorChunk, { objects: OutdoorObject[]; solids: WorldAABB[] }>();
  /** What grows and lies on the bottom of a tile's water. Made the first time somebody goes under. */
  under(c: OutdoorChunk): { objects: OutdoorObject[]; solids: WorldAABB[] } {
    let bed = this.seabeds.get(c);
    if (!bed) {
      const wet = c.water.all || !!c.water.sea || !!c.water.river || c.water.lakes.length > 0;
      const objects = wet ? furnishWater(c, (x, z) => depthOf(c.water, x, z)) : [];
      const solids = objects
        .filter((o) => o.solid)
        .map((o) => ({ minX: o.x - o.w / 2, maxX: o.x + o.w / 2, minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2, heightM: o.h, baseM: o.y }));
      this.seabeds.set(c, (bed = { objects, solids }));
    }
    return bed;
  }

  /** The lowest a diver can be at a point, coming from `feet`: the bottom, or what stands on it. */
  bedAt(x: number, z: number, feet: number): number {
    const c = this.chunkAt(x, z);
    let best = this.groundAt(x, z) - this.depthAt(x, z);
    for (const b of this.under(c).solids)
      if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) {
        const top = b.baseM! + b.heightM!;
        if (top > best && top <= feet + STEP_UP) best = top;
      }
    return best;
  }

  /** Something on the bottom to search, within `reach` metres. */
  sunkenNear(x: number, z: number, reach: number): OutdoorChunk['sunken'][number] | null {
    const far = (s: { x: number; z: number }) => Math.hypot(s.x - x, s.z - z);
    return (
      this.near(x, z, reach)
        .flatMap((c) => c.sunken)
        .filter((s) => far(s) < reach)
        .sort((a, b) => far(a) - far(b))[0] ?? null
    );
  }

  /** How far the feet are under the surface there: as deep as the bottom, until someone floats. */
  sinkAt(x: number, z: number): number {
    return Math.min(AFLOAT, this.depthAt(x, z));
  }

  /** The nearest water deep enough for `by`, within `reach` metres. */
  waterNear(x: number, z: number, by: 'swim' | 'boat', reach: number, radius = 0.3): { x: number; z: number } | null {
    for (let r = 0; r <= reach; r += 0.5)
      for (let i = 0; i < (r ? 24 : 1); i++) {
        const a = (i / 24) * Math.PI * 2;
        const p = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
        if (this.depthAt(p.x, p.z) > 0.3 && !this.blocked(p.x, p.z, radius, undefined, by)) return p;
      }
    return null;
  }

  /**
   * Whether someone can't be at a point. With `feet`, how high they are, what lies below them is no obstacle; and
   * whether water is one depends on what they go `by`.
   */
  /** Whatever stands within so many metres, as plain boxes between two heights. Roofs and ramps count as far as their lowest. */
  boxesNear(x: number, z: number, r: number): (WorldAABB & { y0: number; y1: number })[] {
    const ground = this.groundAt(x, z);
    const out: (WorldAABB & { y0: number; y1: number })[] = [];
    const take = (b: WorldAABB) => {
      if (b.maxX < x - r || b.minX > x + r || b.maxZ < z - r || b.minZ > z + r) return false;
      const [mx, mz] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
      const [y0, y1] = [bottomOf(b, mx, mz, ground), topOf(b, mx, mz, ground)];
      if (y1 - y0 > 0.02) out.push({ ...b, y0, y1 });
      return false;
    };
    this.parked.forEach(take);
    this.forEachChunkNear(x, z, r, (c) => {
      this.spatialOf(c).solids.queryAABB(x - r, x + r, z - r, z + r, take);
      this.forEachModularInteriorSolid(c, x, z, r, take);
      return false;
    });
    return out;
  }
  blocked(x: number, z: number, radius: number, feet?: number, by: GoingBy = 'foot'): boolean {
    if (by === 'dive') {
      // Under the water only what is under it counts, and boats overhead near the surface.
      const y = feet ?? -AFLOAT;
      if (stopsIn(by, this.depthAt(x, z))) return true;
      const on = (b: WorldAABB) => x > b.minX - radius && x < b.maxX + radius && z > b.minZ - radius && z < b.maxZ + radius;
      if (y > -1.7 && this.afloat.some(on)) return true;
      return this.near(x, z, radius + 0.1).some((c) =>
        this.under(c).solids.some((b) => on(b) && b.baseM! + b.heightM! > y + STEP_UP && b.baseM! < y + 1.2),
      );
    }
    if (by === 'float') {
      // Nothing underfoot to be over the edge of: only what is there all the way round counts.
      const [y0, y1] = [(feet ?? 0) + 0.05, (feet ?? 0) + 1.75];
      return this.near(x, z, radius + 0.1).some((c) =>
        this.hull(c).some(
          (b) =>
            x > b.minX - radius && x < b.maxX + radius && z > b.minZ - radius && z < b.maxZ + radius && y1 > b.baseM! && y0 < b.baseM! + b.heightM!,
        ),
      );
    }
    const ground = feet === undefined ? 0 : this.groundAt(x, z);
    // The field that keeps the air in lets a ship through.
    if (by !== 'craft' && this.adrift(x, z, radius)) return true;
    const inside = (b: WorldAABB) => {
      if (x <= b.minX - radius || x >= b.maxX + radius || z <= b.minZ - radius || z >= b.maxZ + radius) return false;
      if (b.wheels && this.wheelsAside) return false;
      const top = topOf(b, x, z, ground);
      const bot = bottomOf(b, x, z, ground);
      if (feet === undefined) return bot < ground + HEADROOM && top > ground + STEP_UP;
      return top > feet + STEP_UP && bot < feet + HEADROOM;
    };
    if (this.parked.some(inside) || (!this.wheelsAside && (this.traffic.some(inside) || this.rolling.some(inside)))) return true;
    const hit = this.forEachChunkNear(x, z, radius + 0.1, (c) => {
      if (this.spatialOf(c).solids.queryAABB(x - radius, x + radius, z - radius, z + radius, inside)) return true;
      if (this.forEachModularInteriorSolid(c, x, z, radius + 0.1, inside)) return true;
      // Whoever is on dry land keeps clear of the edge.
      if (by === 'foot' && inWater(c.water, x, z, radius * 0.5) && !this.bridged(c, x, z, radius * 0.5)) return true;
      return false;
    });
    if (hit) return true;
    if (by === 'boat') {
      // No part of it may touch the shore, a jetty or a bridge.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        if (stopsIn(by, this.depthAt(x + Math.sin(a) * radius, z + Math.cos(a) * radius))) return true;
      }
      return this.afloat.some(inside);
    }
    if (this.world.flags.terrainDeltas && by === 'foot' && feet !== undefined) {
      const base = this.baseGroundAt(x, z);
      if (feet < base - 1.2) {
        const ug = undergroundFloorAt(this.world, x, z, base, feet);
        const surfOpen = this.groundAt(x, z) <= feet + Math.max(STEP_UP, TERRAIN_LAYER_HEIGHT_M * 0.22);
        if (!ug && !surfOpen) return true;
      }
    }
    if (by === 'foot') return false;
    return stopsIn(by, this.depthAt(x, z)) || (by !== 'air' && by !== 'craft' && this.afloat.some(inside));
  }

  /** Whether a point in the air is inside the ground, a building or another solid thing. */
  solidAt(x: number, height: number, z: number, under = false, ignoreBuilding?: { x: number; z: number; w: number; d: number } | null): boolean {
    if (this.isVoid(x, z)) return this.blocked(x, z, 0.15, height - 0.9, 'float');
    const ground = this.groundAt(x, z);
    const y = height - ground;
    if (under && y < 0.3) {
      const deep = this.depthAt(x, z);
      if (deep > 0) return y < 0.2 - deep;
    }
    if (y < 0.15) return true;
    const chunk = this.chunkAt(x, z);
    const hitsSolid = (b: WorldAABB) => {
      if (ignoreBuilding && (b.heightM ?? 0) > 0.4) {
        const bx = (b.minX + b.maxX) / 2;
        const bz = (b.minZ + b.maxZ) / 2;
        if (Math.abs(bx - ignoreBuilding.x) <= ignoreBuilding.w / 2 + 0.15 && Math.abs(bz - ignoreBuilding.z) <= ignoreBuilding.d / 2 + 0.15) {
          return false;
        }
      }
      return (
        x > b.minX - 0.15 &&
        x < b.maxX + 0.15 &&
        z > b.minZ - 0.15 &&
        z < b.maxZ + 0.15 &&
        height >= bottomOf(b, x, z, ground) &&
        height <= topOf(b, x, z, ground)
      );
    };
    return (
      this.spatialOf(chunk).solids.queryAABB(x - 0.15, x + 0.15, z - 0.15, z + 0.15, hitsSolid) ||
      this.forEachModularInteriorSolid(chunk, x, z, 0.25, hitsSolid)
    );
  }

  /** Move as far as possible toward a point, sliding along whatever is in the way. */
  slide(fromX: number, fromZ: number, toX: number, toZ: number, radius: number, feet?: number, by: GoingBy = 'foot'): { x: number; z: number } {
    const blocked = (x: number, z: number) => this.blocked(x, z, radius, feet, by);
    if (!blocked(toX, toZ)) return { x: toX, z: toZ };
    if (feet === undefined && blocked(fromX, fromZ)) return this.nearestFree(fromX, fromZ, radius, by);
    if (Math.abs(toX - fromX) > Math.abs(toZ - fromZ) * 0.2 && !blocked(toX, fromZ)) return { x: toX, z: fromZ };
    if (Math.abs(toZ - fromZ) > Math.abs(toX - fromX) * 0.2 && !blocked(fromX, toZ)) return { x: fromX, z: toZ };
    // Head-on into something narrow, like a tree or lamp post: sidestep toward the nearer gap, if there is one.
    const step = Math.hypot(toX - fromX, toZ - fromZ);
    if (step < 1e-6) return { x: fromX, z: fromZ };
    const ux = (toX - fromX) / step;
    const uz = (toZ - fromZ) / step;
    for (let gap = 0.1; gap <= 1; gap += 0.1)
      for (const side of [1, -1]) {
        const ox = -uz * side;
        const oz = ux * side;
        if (blocked(fromX + ox * gap + ux * (step + 0.05), fromZ + oz * gap + uz * (step + 0.05))) continue;
        const next = { x: fromX + ox * Math.min(step, gap), z: fromZ + oz * Math.min(step, gap) };
        if (!blocked(next.x, next.z)) return next;
      }
    return { x: fromX, z: fromZ };
  }

  /** The nearest dry land, however far out they are. */
  shoreFrom(x: number, z: number): { x: number; z: number } {
    for (let r = 0; r < 2000; r += r < 30 ? 1 : 6)
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const p = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
        if (!this.overWater(p.x, p.z)) return this.nearestFree(p.x, p.z, 0.34);
      }
    return { x, z };
  }

  nearestFree(x: number, z: number, radius: number, by: GoingBy = 'foot', feet?: number): { x: number; z: number } {
    for (let r = 0; r < 24; r += 0.5)
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const p = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
        if (!this.blocked(p.x, p.z, radius, feet, by)) return p;
      }
    return { x, z };
  }

  loadedChunks(): readonly ChunkCoord[] {
    return [...this.chunks.values()].map(({ cx, cy }) => ({ cx, cz: cy }));
  }

  async ensureAround(pos: WorldVec3, radiusChunks: number): Promise<void> {
    this.near(pos.x, pos.z, radiusChunks * CHUNK_METRES);
  }

  unloadFar(pos: WorldVec3, keepRadiusChunks: number): void {
    const cx = Math.floor(pos.x / CHUNK_METRES);
    const cy = Math.floor(pos.z / CHUNK_METRES);
    for (const [key, c] of this.chunks)
      if (Math.max(Math.abs(c.cx - cx), Math.abs(c.cy - cy)) > keepRadiusChunks) (this.chunks.delete(key), this.whole.delete(key));
  }

  dispose(): void {
    this.forget();
  }
}
