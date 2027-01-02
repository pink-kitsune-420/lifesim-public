// Extracted from open-world.ts (safe-refactor slice; original file re-exports all public symbols).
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

/** Small things that a tree flattens or takes down with it. */
export const THINGS = new Set<string>(['street-lamp', 'signpost', 'bench', 'fence', 'hydrant']);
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
export const TEAM_ROOM = 2.2;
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
