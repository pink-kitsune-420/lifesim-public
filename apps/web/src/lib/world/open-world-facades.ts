// Extracted from open-world.ts (safe-refactor slice; original file re-exports buildFacade).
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
import {
  type OutdoorObject,
  type OutdoorDoor,
  type OutdoorField,
  type OutdoorChunk,
  type BarnSpot,
  type CaravanSpot,
  type CeremonySpot,
  type JusticeSpot,
  type BusinessSpot,
  type GatheringSpot,
  type SanitationSpot,
  type WorkshopSite,
  type IndustrySite,
  type HazardSite,
  THINGS,
  isTree,
  TEAM_ROOM,
} from './open-world-types';

/**
 * The walkable city, generated from the same chunks the map draws. One map unit is 0.375 m, so a chunk is 192 m
 * across. East is +X and south is +Z, matching the map.
 */
const GRASS = '#86ae70';
const DECK = '#87939b';
const otherHues = new Map<string, string>();

export function otherGround(c: string, land?: GroundLand): string {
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
export function strewRocks(chunk: WorldMapChunk, ox: number, oz: number, objects: OutdoorObject[]): void {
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
export function layDeck(deck: NonNullable<OutdoorChunk['deck']>, ground: PropPart[], objects: OutdoorObject[], key: string): void {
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
export function layPad(ground: PropPart[], x: number, z: number, w: number, d: number): void {
  ground.push(slab(x, z, w, d, 0.02, '#59636f'), slab(x, z, w - 0.8, d - 0.8, 0.04, '#c8743c'), slab(x, z, w - 1.4, d - 1.4, 0.06, '#4b5561'));
  for (let i = 0; i < 6; i++)
    for (const side of [-1, 1]) ground.push(slab(x + ((i + 0.5) / 6 - 0.5) * (w - 2), z + side * (d / 2 - 0.4), 0.5, 0.26, 0.08, '#dff6ff'));
}
/** Poles down one side of the streets that aren't the main one, the wires between them, and service drops to each house by a pole. */
export function streetLines(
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
export const PLANKS = '#a07a52';
export const SEAM = '#7d5838';

/** How much ground the things a town plan puts out take up. */
export const STANDING: Record<string, [number, number]> = {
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

export const slab = (x: number, z: number, w: number, d: number, y: number, c: string, finish?: WallFinish): PropPart => ({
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

export interface FacadeStyle {
  wall: string;
  roof: string;
  trim: string;
  awning?: string;
  floors: number;
  pitched?: boolean;
  shopfront?: boolean;
}

export const FACADES: Record<string, FacadeStyle> = {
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
export const SHOP: FacadeStyle = { wall: '#dccfc0', roof: '#6a5c56', trim: '#f8f2e8', awning: '#4f8d8a', floors: 2, shopfront: true };
/** The same things as part of a house that can be opened: what is on its roof lifts off with that, the rest goes with the walls. */
export const onOutside = (fittings: readonly PropPart[], bp: BuildingBlueprint): PropPart[] => {
  const top = bp.storeys * bp.storeyH;
  return fittings.map((p) => ({
    ...p,
    houseLayer: p.y >= top ? { level: bp.storeys, role: 'roof' } : { level: 0, role: 'wall', ext: true, facadeOnly: true },
  }));
};
export const INFILL_WALLS = ['#d9b797', '#c9a08a', '#b9c2b0', '#d8cdb8', '#a8b4bd', '#c7927c', '#e0cba4', '#b7a6a0'];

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
export const OPEN_AIR = new Set(['park', 'quay', 'yard', 'farm', 'pasture', 'market-square', 'camp', 'range']);

/** Torches and clutter along the streets of an old town, and gardens, trees and long grass behind the houses. */
/** Where a town has only so many street lamps, they stand by its square and its doors. Those are the ones it does not have. */
export function sparedLamps(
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
