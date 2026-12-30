// Setting-free World Atlas & Hierarchy (`Planet/Ground -> Country/Polity -> Region/Settlement -> District -> Place -> Room`).
// Wraps existing grounds, governance areas, districts, and places without renaming any District.id or Place.id.
// Runs deterministic macro settlement ticks via `diceFor` / FNV-1a hashing — NEVER mutates `game.rng`.

import type { Game, Id, Json, ModApi, World } from '@lifesim/engine';
import { deckVehiclesOf, type VehicleDomain } from './deck-vehicles';
import { groundsOf, isStormy } from './grounds';
import { MONEY, pay } from './ledger';
import { diceFor } from './lines';
import { sandboxRulesOf } from './sandbox-rules';
import { resolveWorldProfile, type WorldEraFamily } from './world-profile';
import { WORLD_VERBS_REGISTRY, type WorldVerbDef } from './world-verbs';

export const WORLD_ATLAS_FLAG = 'worldAtlas';
export const WORLD_ATLAS_TRAVEL_FLAG = 'worldAtlasTravel';
export const REGIONS_REGISTRY = 'regions';
export const REGION_ROUTES_REGISTRY = 'region-routes';

export interface RegionVisitRecord {
  fromRegionId: Id;
  toRegionId: Id;
  routeId: Id;
  mode: RegionRouteMode;
  vehicleLabel: string;
  fare: number;
  travelMinutes: number;
  relocated: boolean;
  at: number;
}

export interface WorldAtlasTravelState {
  currentRegionId?: Id;
  homeRegionId?: Id;
  visits: RegionVisitRecord[];
}

export interface RouteTripEstimate {
  ok: boolean;
  fromRegionId: Id;
  toRegionId: Id;
  route?: RegionRoute;
  mode?: RegionRouteMode;
  travelMinutes: number;
  fare: number;
  vehicleLabel: string;
  playableTargetDistrictId?: Id;
  playableTargetPlaceId?: Id;
  reason?: string;
}

export interface RegionTravelResult {
  ok: boolean;
  estimate: RouteTripEstimate;
  relocated: boolean;
  arrivedPlaceId?: Id;
  notice: string;
}

export type RegionKind = 'planet' | 'country' | 'region' | 'settlement';
export type RegionRouteMode = 'road' | 'rail' | 'water' | 'air' | 'trail' | 'portal' | 'space';

export interface RegionGovernance {
  polity?: string;
  lawAreaId?: string;
  tariffRate?: number;
}

export interface RegionNode {
  id: Id;
  name: string;
  kind: RegionKind;
  parentId?: Id;
  groundId?: Id;
  currencyId?: Id;
  districtIds?: Id[];
  worldProfile?: string;
  coords?: { x: number; y: number };
  governance?: RegionGovernance;
}

export interface RegionRoute {
  id: Id;
  from: Id;
  to: Id;
  mode: RegionRouteMode;
  distanceKm: number;
  travelMinutes: number;
  freightCapacity?: number;
  active?: boolean;
}

export interface SettlementStockpiles {
  food: number;
  materials: number;
  fuel: number;
  goods: number;
}

export interface SettlementMacroState {
  regionId: Id;
  supplyIndex: number;
  priceIndex: number;
  tariffRate: number;
  routeAvailability: number;
  activeRouteIds: Id[];
  stockpiles: SettlementStockpiles;
  updatedAt: number;
}

export interface WorldAtlasState {
  macro: Record<Id, SettlementMacroState>;
  lastTickAt: number;
}

export interface ResolvedWorldAtlas {
  nodes: Record<Id, RegionNode>;
  routes: RegionRoute[];
  districtToSettlement: Record<Id, Id>;
  roots: Id[];
  source: 'registry' | 'derived' | 'merged';
}

/** Local structural interface matching `@lifesim/mod-governments` AreaDef without creating a package cycle. */
export interface AreaLike {
  id: Id;
  name: string;
  level: string;
  within?: Id;
  districts?: readonly Id[];
  ruler?: string;
  silent?: string;
  heard?(game: Game): boolean;
}

export interface DefaultAtlasOptions {
  areas?: readonly AreaLike[];
  currencyId?: Id;
  profileId?: string;
}

function isGame(w: World | Game): w is Game {
  return typeof (w as Game).world === 'object' && typeof (w as Game).content === 'object';
}

/** Pure deterministic FNV-1a 32-bit hash in `[0, 1)`. Never touches `game.rng`. */
function hash01(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function areaLevelToRegionKind(level: string, hasDistricts: boolean): RegionKind {
  const l = level.toLowerCase();
  if (hasDistricts) return 'settlement';
  if (/planet|world|moon|sphere|orb/.test(l)) return 'planet';
  if (/country|realm|treaty|nation|federation|empire|charter|kingdom|republic/.test(l)) return 'country';
  if (/city|town|manor|station|colony|village|hamlet|settlement|outpost/.test(l)) return 'settlement';
  return 'region';
}

function eraDefaultNames(
  era: WorldEraFamily,
  kit: string,
): {
  planet: string;
  country: string;
  region: string;
  neighbors: [string, string];
  primaryMode: RegionRouteMode;
  secondaryMode: RegionRouteMode;
  tariffBase: number;
} {
  if (kit === 'primitive') {
    return {
      planet: 'First Earth',
      country: 'River Kin',
      region: 'Hearth Valley',
      neighbors: ['Flint Crossing', 'Alder Ford'],
      primaryMode: 'trail',
      secondaryMode: 'water',
      tariffBase: 0.0,
    };
  }
  switch (era) {
    case 'medieval':
      return {
        planet: 'Old World',
        country: 'Crownlands',
        region: 'Shire Marches',
        neighbors: ['Millbrook', 'Oakford'],
        primaryMode: 'trail',
        secondaryMode: 'water',
        tariffBase: 0.06,
      };
    case 'industrial':
      return {
        planet: 'Homeworld',
        country: 'Iron Commonwealth',
        region: 'Foundry Basin',
        neighbors: ['Coalbridge', 'Port Ash'],
        primaryMode: 'rail',
        secondaryMode: 'road',
        tariffBase: 0.08,
      };
    case 'arcane':
      return {
        planet: 'Astral Earth',
        country: 'Conclave Reach',
        region: 'Ley Marches',
        neighbors: ['Starwell', 'Veilgate'],
        primaryMode: 'portal',
        secondaryMode: 'road',
        tariffBase: 0.05,
      };
    case 'scifi':
      return {
        planet: 'Homeworld',
        country: 'Orbital Concord',
        region: 'Inner Sector',
        neighbors: ['Relay Nine', 'Kestrel Hub'],
        primaryMode: 'space',
        secondaryMode: 'air',
        tariffBase: 0.04,
      };
    case 'modern':
    default:
      return {
        planet: 'Homeworld',
        country: 'Coastal Republic',
        region: 'Valley District',
        neighbors: ['Pellin', 'Westford'],
        primaryMode: 'road',
        secondaryMode: 'rail',
        tariffBase: 0.05,
      };
  }
}

function defaultFreightCapacity(mode: RegionRouteMode): number {
  switch (mode) {
    case 'rail':
      return 480;
    case 'space':
      return 360;
    case 'water':
      return 420;
    case 'road':
      return 220;
    case 'air':
      return 120;
    case 'portal':
      return 180;
    case 'trail':
    default:
      return 45;
  }
}

function defaultTravelMinutes(mode: RegionRouteMode, distanceKm: number): number {
  const speedKmh: Record<RegionRouteMode, number> = {
    trail: 5,
    water: 18,
    road: 55,
    rail: 85,
    air: 420,
    portal: 120,
    space: 600,
  };
  return Math.max(10, Math.round((distanceKm / speedKmh[mode]) * 60));
}

function averageCoords(world: World, districtIds: readonly Id[]): { x: number; y: number } {
  if (!districtIds.length) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const id of districtIds) {
    const d = world.districts[id];
    if (!d) continue;
    sx += d.x;
    sy += d.y;
    n++;
  }
  return n ? { x: round2(sx / n), y: round2(sy / n) } : { x: 0, y: 0 };
}

function cloneNode(node: RegionNode): RegionNode {
  return {
    ...node,
    ...(node.districtIds ? { districtIds: [...node.districtIds] } : {}),
    ...(node.coords ? { coords: { x: node.coords.x, y: node.coords.y } } : {}),
    ...(node.governance ? { governance: { ...node.governance } } : {}),
  };
}

function cloneRoute(route: RegionRoute): RegionRoute {
  return { ...route };
}

function computeRoots(nodes: Record<Id, RegionNode>): Id[] {
  return Object.values(nodes)
    .filter((n) => !n.parentId || !nodes[n.parentId] || n.parentId === n.id)
    .map((n) => n.id)
    .sort();
}

function rebuildDistrictMap(nodes: Record<Id, RegionNode>, worldDistrictIds: readonly Id[]): Record<Id, Id> {
  const valid = new Set(worldDistrictIds);
  const map: Record<Id, Id> = {};
  const list = Object.values(nodes).sort((a, b) => {
    const rank = (k: RegionKind) => (k === 'settlement' ? 0 : k === 'region' ? 1 : k === 'country' ? 2 : 3);
    return rank(a.kind) - rank(b.kind) || a.id.localeCompare(b.id);
  });
  for (const n of list) {
    for (const dId of n.districtIds ?? []) {
      if (valid.has(dId) && !map[dId]) map[dId] = n.id;
    }
  }
  return map;
}

/**
 * Wrap existing grounds, optional governance areas, and districts into a normalized setting-free World Atlas.
 * Preserves every existing `District.id` and `Place.id` verbatim and never mutates `world` or `game.rng`.
 */
export function buildDefaultAtlas(world: World, opts?: DefaultAtlasOptions): ResolvedWorldAtlas {
  const profile = resolveWorldProfile(world);
  const kit = String(world.flags.worldKit ?? '');
  const defaults = eraDefaultNames(profile.eraFamily, kit);
  const currencyId = opts?.currencyId ?? profile.vocabulary.currencyName;
  const profileId = opts?.profileId ?? profile.id;
  const grounds = groundsOf(world);
  const groundIds = Object.keys(grounds).sort();
  const worldDistrictIds = Object.keys(world.districts).sort();
  const worldDistrictSet = new Set(worldDistrictIds);

  const nodes: Record<Id, RegionNode> = {};
  const routes: RegionRoute[] = [];
  const claimedDistricts = new Set<Id>();

  const defaultPlanetId = groundIds.length === 1 ? `atlas.planet.${groundIds[0]}` : 'atlas.planet.home';

  // Ensure planet nodes exist for every declared ground (or a single Homeworld when none exist).
  if (groundIds.length > 0) {
    for (const gid of groundIds) {
      const g = grounds[gid]!;
      const pid = `atlas.planet.${gid}`;
      nodes[pid] = {
        id: pid,
        name: g.name,
        kind: 'planet',
        groundId: gid,
        currencyId,
        worldProfile: profileId,
        ...(g.at ? { coords: { x: g.at.x, y: g.at.y } } : {}),
      };
    }
  } else {
    nodes[defaultPlanetId] = {
      id: defaultPlanetId,
      name: defaults.planet,
      kind: 'planet',
      currencyId,
      worldProfile: profileId,
      coords: { x: 0, y: 0 },
    };
  }

  // Integrate active governance areas when supplied.
  const areas = opts?.areas ?? [];
  if (areas.length > 0) {
    const areaById = new Map(areas.map((a) => [a.id, a]));
    const activeAreaIds = new Set<Id>();

    // Walk up from any area that directly references a district present in this world.
    for (const a of areas) {
      const matchingDistricts = (a.districts ?? []).filter((d) => worldDistrictSet.has(d));
      if (!matchingDistricts.length) continue;
      let cur: AreaLike | undefined = a;
      const seen = new Set<Id>();
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        activeAreaIds.add(cur.id);
        cur = cur.within ? areaById.get(cur.within) : undefined;
      }
    }

    for (const a of areas) {
      if (!activeAreaIds.has(a.id)) continue;
      const districtIds = [...new Set((a.districts ?? []).filter((d) => worldDistrictSet.has(d)))].sort();
      const kind = areaLevelToRegionKind(a.level, districtIds.length > 0);
      const groundId = districtIds.map((d) => world.districts[d]?.ground).find((g): g is string => !!g);
      const hasValidParent = !!a.within && activeAreaIds.has(a.within) && a.within !== a.id;
      const parentId = hasValidParent ? a.within! : kind === 'planet' ? undefined : groundId ? `atlas.planet.${groundId}` : defaultPlanetId;
      for (const d of districtIds) claimedDistricts.add(d);
      const tariffBase = a.silent ? 0 : round3(defaults.tariffBase + (hash01(`tariff:${world.seed}:${a.id}`) - 0.5) * 0.02);
      nodes[a.id] = {
        id: a.id,
        name: a.name,
        kind,
        ...(parentId ? { parentId } : {}),
        ...(groundId ? { groundId } : {}),
        currencyId,
        ...(districtIds.length ? { districtIds } : {}),
        worldProfile: profileId,
        coords: averageCoords(world, districtIds),
        governance: {
          ...(a.ruler ? { polity: a.ruler } : a.level ? { polity: a.level } : {}),
          lawAreaId: a.id,
          tariffRate: clamp(tariffBase, 0, 0.35),
        },
      };
    }

    // If a root active country/region came from areas without referencing a planet node, attach it under the default planet
    // when this is a single-planet world so the breadcrumb always starts at Planet/Ground.
    if (groundIds.length === 0 && nodes[defaultPlanetId]) {
      for (const n of Object.values(nodes)) {
        if (n.id === defaultPlanetId || n.kind === 'planet') continue;
        if (!n.parentId || !nodes[n.parentId]) n.parentId = defaultPlanetId;
      }
    }
  }

  // Group any unclaimed districts by ground (or 'home') so 100% of world.districts belong to a settlement node.
  const unclaimedByGround = new Map<string, Id[]>();
  for (const dId of worldDistrictIds) {
    if (claimedDistricts.has(dId)) continue;
    const key = world.districts[dId]?.ground ?? 'home';
    const bucket = unclaimedByGround.get(key) ?? [];
    bucket.push(dId);
    unclaimedByGround.set(key, bucket);
  }

  for (const [gKey, dIds] of [...unclaimedByGround.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const sorted = [...dIds].sort();
    const ground = grounds[gKey];
    const planetId = ground ? `atlas.planet.${gKey}` : defaultPlanetId;
    if (!nodes[planetId]) {
      nodes[planetId] = {
        id: planetId,
        name: ground?.name ?? defaults.planet,
        kind: 'planet',
        ...(ground ? { groundId: gKey } : {}),
        currencyId,
        worldProfile: profileId,
        ...(ground?.at ? { coords: { x: ground.at.x, y: ground.at.y } } : {}),
      };
    }
    const suffix = gKey === 'home' ? 'home' : gKey;
    const countryId = `atlas.country.${suffix}`;
    const regionId = `atlas.region.${suffix}`;
    const settlementId = `atlas.settlement.${suffix}`;

    if (!nodes[countryId]) {
      nodes[countryId] = {
        id: countryId,
        name: ground ? `${ground.name} Charter` : defaults.country,
        kind: 'country',
        parentId: planetId,
        ...(ground ? { groundId: gKey } : {}),
        currencyId,
        worldProfile: profileId,
        governance: { polity: ground ? `${ground.name} Accord` : defaults.country, tariffRate: defaults.tariffBase },
      };
    }
    if (!nodes[regionId]) {
      nodes[regionId] = {
        id: regionId,
        name: ground ? `${ground.name} Reach` : defaults.region,
        kind: 'region',
        parentId: countryId,
        ...(ground ? { groundId: gKey } : {}),
        currencyId,
        worldProfile: profileId,
        governance: { polity: defaults.region, tariffRate: defaults.tariffBase },
      };
    }
    const primaryDistrict = world.districts[sorted[0]!];
    const settlementName = ground?.name ?? primaryDistrict?.name ?? 'Local Settlement';
    nodes[settlementId] = {
      id: settlementId,
      name: settlementName,
      kind: 'settlement',
      parentId: regionId,
      ...(ground ? { groundId: gKey } : {}),
      currencyId,
      districtIds: sorted,
      worldProfile: profileId,
      coords: averageCoords(world, sorted),
      governance: {
        polity: settlementName,
        tariffRate: round3(clamp(defaults.tariffBase + (hash01(`tariff:${world.seed}:${settlementId}`) - 0.5) * 0.02, 0, 0.35)),
      },
    };
  }

  // Synthesize deterministic routes between playable settlements.
  const playableSettlements = Object.values(nodes)
    .filter((n) => n.kind === 'settlement' && (n.districtIds?.length ?? 0) > 0)
    .sort((a, b) => a.id.localeCompare(b.id));

  const seenRoutePairs = new Set<string>();
  const addRoute = (from: Id, to: Id, mode: RegionRouteMode, distanceKm: number, active = true) => {
    if (from === to) return;
    const key = from < to ? `${from}|${to}` : `${to}|${from}`;
    if (seenRoutePairs.has(key)) return;
    seenRoutePairs.add(key);
    routes.push({
      id: `route:${from}->${to}`,
      from,
      to,
      mode,
      distanceKm: Math.max(1, Math.round(distanceKm)),
      travelMinutes: defaultTravelMinutes(mode, Math.max(1, distanceKm)),
      freightCapacity: defaultFreightCapacity(mode),
      active,
    });
  };

  if (playableSettlements.length > 1) {
    for (let i = 0; i < playableSettlements.length; i++) {
      for (let j = i + 1; j < playableSettlements.length; j++) {
        const a = playableSettlements[i]!;
        const b = playableSettlements[j]!;
        const crossGround = (a.groundId ?? '') !== (b.groundId ?? '');
        const mode: RegionRouteMode = crossGround ? 'space' : defaults.primaryMode;
        const ax = a.coords?.x ?? 0;
        const ay = a.coords?.y ?? 0;
        const bx = b.coords?.x ?? 0;
        const by = b.coords?.y ?? 0;
        const baseDist = Math.hypot(ax - bx, ay - by);
        const distKm = crossGround
          ? Math.max(120, Math.round(baseDist > 0 ? baseDist * 18 : 260 + hash01(`dist:${a.id}:${b.id}`) * 400))
          : Math.max(8, Math.round(baseDist > 0 ? baseDist * 4 : 18 + hash01(`dist:${a.id}:${b.id}`) * 36));
        addRoute(a.id, b.id, mode, distKm, true);
      }
    }
  }

  // Ensure every playable settlement has neighboring settlements & routes on Day 1.
  for (const s of playableSettlements) {
    const existingCount = routes.filter((r) => r.from === s.id || r.to === s.id).length;
    if (existingCount > 0) continue;
    const parentId = s.parentId && nodes[s.parentId] ? s.parentId : defaultPlanetId;
    const neighborModes: [RegionRouteMode, RegionRouteMode] = [defaults.primaryMode, defaults.secondaryMode];
    for (let i = 0; i < 2; i++) {
      const nbId = `${s.id}.neighbor.${i + 1}`;
      const nbName = defaults.neighbors[i]!;
      const distKm = Math.round((i === 0 ? 18 : 42) + hash01(`nb:${world.seed}:${nbId}`) * 24);
      nodes[nbId] = {
        id: nbId,
        name: nbName,
        kind: 'settlement',
        parentId,
        ...(s.groundId ? { groundId: s.groundId } : {}),
        currencyId,
        districtIds: [],
        worldProfile: profileId,
        coords: {
          x: round2((s.coords?.x ?? 0) + (i === 0 ? distKm * 0.6 : -distKm * 0.5)),
          y: round2((s.coords?.y ?? 0) + (i === 0 ? -distKm * 0.25 : distKm * 0.35)),
        },
        governance: {
          polity: nodes[parentId]?.name ?? nbName,
          tariffRate: round3(clamp(defaults.tariffBase + (i === 0 ? 0.01 : 0.03) + (hash01(`nt:${world.seed}:${nbId}`) - 0.5) * 0.02, 0, 0.35)),
        },
      };
      addRoute(s.id, nbId, neighborModes[i]!, distKm, true);
    }
  }

  const districtToSettlement = rebuildDistrictMap(nodes, worldDistrictIds);
  const roots = computeRoots(nodes);
  routes.sort((a, b) => a.travelMinutes - b.travelMinutes || a.id.localeCompare(b.id));

  return {
    nodes,
    routes,
    districtToSettlement,
    roots,
    source: 'derived',
  };
}

/**
 * Resolve the active World Atlas for a `Game` or `World`, merging explicit `'regions'` and `'region-routes'`
 * registries over the automatically derived default hierarchy while ensuring pack isolation.
 */
export function resolveAtlas(worldOrGame: World | Game): ResolvedWorldAtlas {
  const world = isGame(worldOrGame) ? worldOrGame.world : worldOrGame;
  if (!isGame(worldOrGame)) return buildDefaultAtlas(world);

  const game = worldOrGame;
  const areaReg = game.content.customRegistry<AreaLike>('areas');
  const areas = areaReg ? areaReg.all().filter((a) => a.heard?.(game) ?? true) : [];
  const currencyReg = game.content.customRegistry<{ id: Id }>('currencies');
  const currencyId = currencyReg?.all()[0]?.id;

  const derived = buildDefaultAtlas(world, { areas, currencyId });
  const regRegions = game.content.customRegistry<RegionNode>(REGIONS_REGISTRY)?.all() ?? [];
  const regRoutes = game.content.customRegistry<RegionRoute>(REGION_ROUTES_REGISTRY)?.all() ?? [];

  if (!regRegions.length && !regRoutes.length) return derived;

  const worldDistrictIds = Object.keys(world.districts).sort();
  const worldDistrictSet = new Set(worldDistrictIds);
  const groundIds = new Set(Object.keys(groundsOf(world)));

  // Filter registered regions to those belonging to this world so add-on packs don't leak across unrelated worlds.
  const keptRegions = regRegions.filter((r) => {
    if (r.districtIds && r.districtIds.length > 0) {
      return r.districtIds.some((d) => worldDistrictSet.has(d));
    }
    if (r.groundId && groundIds.size > 0 && groundIds.has(r.groundId)) return true;
    // Allow container or off-screen neighbor nodes when their parent or a sibling connects to this world.
    return !r.districtIds || r.districtIds.length === 0;
  });

  // Include ancestor/neighbor nodes only if reachable from a world-connected region or explicitly district-free inside a connected tree.
  const connectedIds = new Set<Id>();
  const keptById = new Map(keptRegions.map((r) => [r.id, r]));
  for (const r of keptRegions) {
    const hasWorldDistrict = !!r.districtIds?.some((d) => worldDistrictSet.has(d));
    const hasWorldGround = !!r.groundId && groundIds.has(r.groundId);
    if (hasWorldDistrict || hasWorldGround) {
      connectedIds.add(r.id);
      let cur: RegionNode | undefined = r;
      const seen = new Set<Id>();
      while (cur?.parentId && !seen.has(cur.parentId)) {
        seen.add(cur.parentId);
        const parent = keptById.get(cur.parentId);
        if (!parent) break;
        connectedIds.add(parent.id);
        cur = parent;
      }
    }
  }
  // Include off-screen neighbors whose parent is already connected.
  let added = true;
  while (added) {
    added = false;
    for (const r of keptRegions) {
      if (connectedIds.has(r.id)) continue;
      if ((!r.districtIds || r.districtIds.length === 0) && r.parentId && connectedIds.has(r.parentId)) {
        connectedIds.add(r.id);
        added = true;
      }
    }
  }

  const activeRegRegions = keptRegions.filter((r) => connectedIds.has(r.id));
  const activeRegRoutes = regRoutes.filter((rt) => connectedIds.has(rt.from) && connectedIds.has(rt.to));

  if (!activeRegRegions.length && !activeRegRoutes.length) return derived;

  // Check if registered regions cover all world districts directly.
  const regClaimed = new Set<Id>();
  for (const r of activeRegRegions) {
    for (const d of r.districtIds ?? []) {
      if (worldDistrictSet.has(d)) regClaimed.add(d);
    }
  }
  const coversAll = worldDistrictIds.every((d) => regClaimed.has(d));

  const nodes: Record<Id, RegionNode> = coversAll ? {} : Object.fromEntries(Object.entries(derived.nodes).map(([k, v]) => [k, cloneNode(v)]));
  for (const r of activeRegRegions) {
    const filteredDistricts = r.districtIds ? r.districtIds.filter((d) => worldDistrictSet.has(d)) : undefined;
    nodes[r.id] = {
      ...cloneNode(r),
      ...(filteredDistricts !== undefined ? { districtIds: filteredDistricts } : {}),
    };
  }

  const routeMap = new Map<Id, RegionRoute>();
  if (!coversAll) {
    for (const rt of derived.routes) {
      if (nodes[rt.from] && nodes[rt.to]) routeMap.set(rt.id, cloneRoute(rt));
    }
  }
  for (const rt of activeRegRoutes) {
    if (nodes[rt.from] && nodes[rt.to]) routeMap.set(rt.id, cloneRoute(rt));
  }

  const routes = [...routeMap.values()].sort((a, b) => a.travelMinutes - b.travelMinutes || a.id.localeCompare(b.id));
  const districtToSettlement = rebuildDistrictMap(nodes, worldDistrictIds);
  const roots = computeRoots(nodes);

  return {
    nodes,
    routes,
    districtToSettlement,
    roots,
    source: coversAll && activeRegRegions.length > 0 ? 'registry' : 'merged',
  };
}

/** Root-first hierarchy chain (`[planet, ..., settlement]`) containing `districtId`, preserving `districtId` verbatim. */
export function regionChainForDistrict(worldOrGame: World | Game, districtId: Id): RegionNode[] {
  const atlas = resolveAtlas(worldOrGame);
  const settlementId = atlas.districtToSettlement[districtId];
  if (!settlementId) return [];
  const chain: RegionNode[] = [];
  const seen = new Set<Id>();
  let cur: RegionNode | undefined = atlas.nodes[settlementId];
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.push(cur);
    cur = cur.parentId ? atlas.nodes[cur.parentId] : undefined;
  }
  return chain.reverse();
}

/** Routes attached to `regionId`, sorted deterministically by `travelMinutes` then `id`. */
export function routesFromRegion(worldOrGame: World | Game, regionId: Id, opts?: { activeOnly?: boolean; includeIncoming?: boolean }): RegionRoute[] {
  const includeIncoming = opts?.includeIncoming !== false;
  const activeOnly = opts?.activeOnly === true;
  const atlas = resolveAtlas(worldOrGame);
  return atlas.routes
    .filter((r) => {
      const touches = r.from === regionId || (includeIncoming && r.to === regionId);
      if (!touches) return false;
      if (activeOnly && r.active === false) return false;
      return true;
    })
    .sort((a, b) => a.travelMinutes - b.travelMinutes || a.id.localeCompare(b.id));
}

function savedAtlasState(world: World): WorldAtlasState | undefined {
  const raw = world.flags[WORLD_ATLAS_FLAG] as unknown as WorldAtlasState | undefined;
  if (!raw || typeof raw !== 'object' || !raw.macro || typeof raw.macro !== 'object') return undefined;
  return raw;
}

function cloneMacro(m: SettlementMacroState): SettlementMacroState {
  return {
    ...m,
    activeRouteIds: [...m.activeRouteIds],
    stockpiles: { ...m.stockpiles },
  };
}

function baselineMacroFor(worldOrGame: World | Game, regionId: Id): SettlementMacroState {
  const world = isGame(worldOrGame) ? worldOrGame.world : worldOrGame;
  const atlas = resolveAtlas(worldOrGame);
  const node = atlas.nodes[regionId];
  const seed = `${world.seed}:${regionId}`;
  const food = Math.round(52 + hash01(`${seed}:food`) * 32);
  const materials = Math.round(48 + hash01(`${seed}:mat`) * 34);
  const fuel = Math.round(46 + hash01(`${seed}:fuel`) * 34);
  const goods = Math.round(50 + hash01(`${seed}:goods`) * 32);
  const supplyIndex = Math.round((food + materials + fuel + goods) / 4);
  const tariffRate = round3(clamp(node?.governance?.tariffRate ?? 0.05, 0, 0.35));
  const attached = atlas.routes.filter((r) => r.from === regionId || r.to === regionId);
  const activeRouteIds = attached.filter((r) => r.active !== false).map((r) => r.id);
  const routeAvailability = attached.length ? round2(activeRouteIds.length / attached.length) : 1;
  const priceIndex = round2(clamp(1 + (60 - supplyIndex) * 0.008 + tariffRate * 0.4, 0.75, 1.45));
  return {
    regionId,
    supplyIndex,
    priceIndex,
    tariffRate,
    routeAvailability,
    activeRouteIds,
    stockpiles: { food, materials, fuel, goods },
    updatedAt: world.time,
  };
}

/** Read macro settlement state for `regionId`, or return a pure deterministic baseline when not yet ticked. */
export function macroStateOf(worldOrGame: World | Game, regionId: Id): SettlementMacroState {
  const world = isGame(worldOrGame) ? worldOrGame.world : worldOrGame;
  const saved = savedAtlasState(world)?.macro[regionId];
  if (saved) return cloneMacro(saved);
  return baselineMacroFor(worldOrGame, regionId);
}

/** Deterministic hourly macro tick for all settlements in the atlas. Zero `game.rng` mutation. */
export function stepWorldAtlas(game: Game): boolean {
  const atlas = resolveAtlas(game);
  const settlements = Object.values(atlas.nodes)
    .filter((n) => n.kind === 'settlement')
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!settlements.length) return false;

  const hourBucket = Math.floor(game.world.time / 60);
  const prevState = savedAtlasState(game.world);
  const stormy = isStormy(game.world);
  const nextMacro: Record<Id, SettlementMacroState> = {};
  let changed = !prevState;

  for (const s of settlements) {
    const prev = prevState?.macro[s.id] ?? baselineMacroFor(game, s.id);
    const dice = diceFor(game, `world-atlas:${hourBucket}:${s.id}`);
    const drift = (cur: number, target: number) => Math.round(clamp(cur + (dice.next() - 0.5) * 6 + (target - cur) * 0.08, 10, 100));

    const food = drift(prev.stockpiles.food, 62);
    const materials = drift(prev.stockpiles.materials, 58);
    const fuel = drift(prev.stockpiles.fuel, 55);
    const goods = drift(prev.stockpiles.goods, 60);
    const supplyIndex = Math.round(clamp((food + materials + fuel + goods) / 4, 15, 95));

    const baseTariff = s.governance?.tariffRate ?? prev.tariffRate;
    const tariffRate = round3(clamp(baseTariff + (dice.next() - 0.5) * 0.008, 0, 0.35));

    const attached = atlas.routes.filter((r) => r.from === s.id || r.to === s.id);
    const activeRouteIds: Id[] = [];
    for (const r of attached) {
      if (r.active === false) continue;
      const weatherExposed = r.mode === 'water' || r.mode === 'air' || r.mode === 'trail';
      const disrupted = stormy && weatherExposed && dice.next() < 0.38;
      if (!disrupted) activeRouteIds.push(r.id);
    }
    if (attached.length > 0 && activeRouteIds.length === 0 && !stormy) {
      activeRouteIds.push(attached[0]!.id);
    }
    const routeAvailability = attached.length ? round2(activeRouteIds.length / attached.length) : 1;
    const priceIndex = round2(clamp(1 + (60 - supplyIndex) * 0.008 + tariffRate * 0.4 + (1 - routeAvailability) * 0.14, 0.75, 1.45));

    const next: SettlementMacroState = {
      regionId: s.id,
      supplyIndex,
      priceIndex,
      tariffRate,
      routeAvailability,
      activeRouteIds,
      stockpiles: { food, materials, fuel, goods },
      updatedAt: game.world.time,
    };
    nextMacro[s.id] = next;

    if (
      !prevState?.macro[s.id] ||
      prev.supplyIndex !== next.supplyIndex ||
      prev.priceIndex !== next.priceIndex ||
      prev.tariffRate !== next.tariffRate ||
      prev.routeAvailability !== next.routeAvailability ||
      prev.activeRouteIds.join(',') !== next.activeRouteIds.join(',') ||
      prev.stockpiles.food !== next.stockpiles.food ||
      prev.stockpiles.materials !== next.stockpiles.materials ||
      prev.stockpiles.fuel !== next.stockpiles.fuel ||
      prev.stockpiles.goods !== next.stockpiles.goods
    ) {
      changed = true;
    }
  }

  if (!changed) return false;
  const state: WorldAtlasState = { macro: nextMacro, lastTickAt: game.world.time };
  game.emit('world.region.tick', { state });
  return true;
}

/** Update a single region's macro state via a replayable `world.region.update` event (`noise: true`). */
export function updateRegionMacro(game: Game, regionId: Id, patch: Partial<SettlementMacroState>): void {
  game.emit('world.region.update', { regionId, patch });
}

const EMPTY_ATLAS_TRAVEL: WorldAtlasTravelState = { visits: [] };

const ROUTE_MODE_BASE_FARE_PER_KM: Record<RegionRouteMode, number> = {
  trail: 0.15,
  road: 0.35,
  rail: 0.45,
  water: 0.55,
  air: 1.4,
  portal: 0.9,
  space: 2.2,
};

const ROUTE_MODE_TRANSIT_LABEL: Record<RegionRouteMode, string> = {
  trail: 'Foot / Pack Caravan',
  road: 'Regional Coach / Road Transit',
  rail: 'Passenger Rail',
  water: 'Ferry / Packet Vessel',
  air: 'Air Charter',
  portal: 'Ley Portal Transit',
  space: 'Orbital Shuttle',
};

function routeCompatibleWithDomain(mode: RegionRouteMode, domain: VehicleDomain): boolean {
  if (mode === 'road' || mode === 'trail') return domain === 'land';
  if (mode === 'rail') return domain === 'rail';
  if (mode === 'water') return domain === 'water';
  if (mode === 'air') return domain === 'air';
  if (mode === 'space') return domain === 'offworld';
  return false;
}

/** Read persistent regional travel/relocation state (stored separately from `noise: true` macro state). */
export function atlasTravelStateOf(world: World): WorldAtlasTravelState {
  const raw = world.flags[WORLD_ATLAS_TRAVEL_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_ATLAS_TRAVEL;
  const st = raw as unknown as WorldAtlasTravelState;
  return {
    ...(st.currentRegionId ? { currentRegionId: st.currentRegionId } : {}),
    ...(st.homeRegionId ? { homeRegionId: st.homeRegionId } : {}),
    visits: Array.isArray(st.visits) ? st.visits : [],
  };
}

/** Resolve the character's current atlas settlement node (respects off-screen regional excursions). */
export function currentRegionOf(game: Game, actorId: Id = game.player.id): RegionNode | undefined {
  const atlas = resolveAtlas(game);
  if (actorId === game.player.id) {
    const travel = atlasTravelStateOf(game.world);
    if (travel.currentRegionId && atlas.nodes[travel.currentRegionId]) {
      return atlas.nodes[travel.currentRegionId];
    }
  }
  const actor = game.world.characters[actorId];
  const place = actor ? game.world.places[actor.location] : undefined;
  if (!place) return undefined;
  const chain = regionChainForDistrict(game, place.district);
  return chain.at(-1);
}

/** Estimate travel duration, fare, vehicle option, and playable target place between two atlas regions. */
export function estimateRouteTrip(game: Game, fromRegionId: Id, toRegionId: Id, opts?: { vehicleSpecId?: Id }): RouteTripEstimate {
  const atlas = resolveAtlas(game);
  const fromNode = atlas.nodes[fromRegionId];
  const toNode = atlas.nodes[toRegionId];
  if (!fromNode || !toNode) {
    return {
      ok: false,
      fromRegionId,
      toRegionId,
      travelMinutes: 0,
      fare: 0,
      vehicleLabel: 'Unavailable',
      reason: 'Unknown origin or destination settlement.',
    };
  }
  if (fromRegionId === toRegionId) {
    return {
      ok: false,
      fromRegionId,
      toRegionId,
      travelMinutes: 0,
      fare: 0,
      vehicleLabel: 'Already here',
      reason: `You are already in ${toNode.name}.`,
    };
  }

  const route = atlas.routes.find((r) => (r.from === fromRegionId && r.to === toRegionId) || (r.from === toRegionId && r.to === fromRegionId));
  if (!route) {
    return {
      ok: false,
      fromRegionId,
      toRegionId,
      travelMinutes: 0,
      fare: 0,
      vehicleLabel: 'No route',
      reason: `No direct route connects ${fromNode.name} and ${toNode.name}.`,
    };
  }

  const fromMacro = macroStateOf(game, fromRegionId);
  const routeActive = route.active !== false && (fromMacro.activeRouteIds.length === 0 || fromMacro.activeRouteIds.includes(route.id));
  if (!routeActive) {
    return {
      ok: false,
      fromRegionId,
      toRegionId,
      route,
      mode: route.mode,
      travelMinutes: route.travelMinutes,
      fare: 0,
      vehicleLabel: ROUTE_MODE_TRANSIT_LABEL[route.mode],
      reason: `Route to ${toNode.name} is temporarily disrupted.`,
    };
  }

  let vehicleLabel = ROUTE_MODE_TRANSIT_LABEL[route.mode];
  let speedFactor = 1;
  let fareFactor = 1;

  if (opts?.vehicleSpecId) {
    const chosen = deckVehiclesOf(game).find((v) => v.id === opts.vehicleSpecId);
    if (chosen && routeCompatibleWithDomain(route.mode, chosen.domain)) {
      vehicleLabel = chosen.label;
      const baseSpeed = route.mode === 'trail' ? 5 : route.mode === 'road' ? 55 : route.mode === 'rail' ? 85 : route.mode === 'water' ? 18 : 420;
      speedFactor = clamp(baseSpeed / Math.max(5, chosen.speedKmh), 0.45, 1.35);
      fareFactor = 0.55;
    }
  }

  const destMacro = macroStateOf(game, toRegionId);
  const travelMinutes = Math.max(5, Math.round(route.travelMinutes * speedFactor));
  const rawFare = Math.max(2, route.distanceKm * ROUTE_MODE_BASE_FARE_PER_KM[route.mode] * fareFactor * (1 + destMacro.tariffRate));
  const fare = round2(rawFare);

  let playableTargetDistrictId: Id | undefined;
  let playableTargetPlaceId: Id | undefined;
  for (const did of toNode.districtIds ?? []) {
    if (!game.world.districts[did]) continue;
    const place = Object.values(game.world.places).find((p) => p.district === did);
    if (place) {
      playableTargetDistrictId = did;
      playableTargetPlaceId = place.id;
      break;
    }
    playableTargetDistrictId ??= did;
  }

  return {
    ok: true,
    fromRegionId,
    toRegionId,
    route,
    mode: route.mode,
    travelMinutes,
    fare,
    vehicleLabel,
    ...(playableTargetDistrictId ? { playableTargetDistrictId } : {}),
    ...(playableTargetPlaceId ? { playableTargetPlaceId } : {}),
  };
}

/**
 * Execute physical inter-city travel (and optional relocation) along an atlas route.
 * Moves the actor directly when the destination has playable districts, or logs a regional
 * excursion and applies a deterministic macro supply update for off-screen neighbor cities.
 */
export function travelBetweenRegions(
  game: Game,
  actorId: Id,
  targetRegionId: Id,
  opts?: { relocate?: boolean; vehicleSpecId?: Id; advanceTime?: boolean },
): RegionTravelResult {
  const origin = currentRegionOf(game, actorId);
  const atlas = resolveAtlas(game);
  const target = atlas.nodes[targetRegionId];
  const fromRegionId = origin?.id ?? '';

  const est = estimateRouteTrip(game, fromRegionId, targetRegionId, { vehicleSpecId: opts?.vehicleSpecId });
  if (!est.ok || !est.route || !est.mode || !target) {
    return {
      ok: false,
      estimate: est,
      relocated: false,
      notice: est.reason ?? 'Route unavailable.',
    };
  }

  const sandbox = sandboxRulesOf(game);
  const freeTravel = sandbox.freeShopping || sandbox.freeEdit;
  if (!freeTravel && est.fare > 0 && game.stat(actorId, MONEY) < est.fare) {
    const reason = `Need ${est.fare.toFixed(2)} for ${est.vehicleLabel} fare to ${target.name}.`;
    return {
      ok: false,
      estimate: { ...est, ok: false, reason },
      relocated: false,
      notice: reason,
    };
  }

  const paidFare = freeTravel ? 0 : est.fare;
  if (paidFare > 0) {
    pay(game, actorId, -paidFare, {
      with: target.name,
      category: 'transport',
      note: `${est.mode} route from ${origin?.name ?? fromRegionId}`,
    });
  }

  const relocated = opts?.relocate === true;
  const visit: RegionVisitRecord = {
    fromRegionId,
    toRegionId: targetRegionId,
    routeId: est.route.id,
    mode: est.mode,
    vehicleLabel: est.vehicleLabel,
    fare: paidFare,
    travelMinutes: est.travelMinutes,
    relocated,
    at: game.world.time,
  };
  game.emit('world.region.travel', { visit });

  if (est.playableTargetPlaceId) {
    game.emit('move', { who: actorId, to: est.playableTargetPlaceId });
  } else {
    // Deterministic trade ripple on visiting an off-screen regional settlement (zero `game.rng` mutation).
    const m = macroStateOf(game, targetRegionId);
    const nextGoods = Math.round(clamp(m.stockpiles.goods + 1, 10, 100));
    const nextSupply = Math.round(clamp((m.stockpiles.food + m.stockpiles.materials + m.stockpiles.fuel + nextGoods) / 4, 15, 95));
    updateRegionMacro(game, targetRegionId, {
      stockpiles: { ...m.stockpiles, goods: nextGoods },
      supplyIndex: nextSupply,
    });
  }

  if (opts?.advanceTime !== false && est.travelMinutes > 0) {
    game.advance(est.travelMinutes);
  }

  const actionWord = relocated ? 'Relocated to' : 'Traveled to';
  const fareWord = paidFare > 0 ? ` (${paidFare.toFixed(2)} fare)` : ' (free)';
  return {
    ok: true,
    estimate: est,
    relocated,
    ...(est.playableTargetPlaceId ? { arrivedPlaceId: est.playableTargetPlaceId } : {}),
    notice: `${actionWord} ${target.name} via ${est.vehicleLabel} · ${est.travelMinutes}m${fareWord}.`,
  };
}

export function registerWorldAtlas(api: ModApi): void {
  api.defineRegistry<RegionNode>(REGIONS_REGISTRY);
  api.defineRegistry<RegionRoute>(REGION_ROUTES_REGISTRY);

  const verbs = api.registry<WorldVerbDef>(WORLD_VERBS_REGISTRY);
  if (!verbs.get('atlas.travel-region')) {
    verbs.add({
      id: 'atlas.travel-region',
      label: 'Travel regional route',
      category: 'Go',
      modes: ['hands-on', 'queued'],
      targetKinds: ['place', 'vehicle', 'rail', 'caravan'],
      minutes: 45,
      interruptible: true,
    });
  }

  api.event<{ visit: RegionVisitRecord }>({
    id: 'world.region.travel',
    reduce(world, d) {
      const prev = atlasTravelStateOf(world);
      const visits = [...prev.visits, d.visit].slice(-20);
      const next: WorldAtlasTravelState = {
        currentRegionId: d.visit.toRegionId,
        ...(d.visit.relocated ? { homeRegionId: d.visit.toRegionId } : prev.homeRegionId ? { homeRegionId: prev.homeRegionId } : {}),
        visits,
      };
      world.flags[WORLD_ATLAS_TRAVEL_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ state: WorldAtlasState }>({
    id: 'world.region.tick',
    noise: true,
    reduce(world, d) {
      const macro: Record<Id, SettlementMacroState> = {};
      for (const [id, m] of Object.entries(d.state.macro)) macro[id] = cloneMacro(m);
      world.flags[WORLD_ATLAS_FLAG] = { macro, lastTickAt: d.state.lastTickAt } as unknown as Json;
    },
  });

  api.event<{ regionId: Id; patch: Partial<SettlementMacroState> }>({
    id: 'world.region.update',
    noise: true,
    reduce(world, d) {
      const prev = savedAtlasState(world);
      const next: WorldAtlasState = prev
        ? {
            lastTickAt: world.time,
            macro: Object.fromEntries(Object.entries(prev.macro).map(([k, v]) => [k, cloneMacro(v)])),
          }
        : { macro: {}, lastTickAt: world.time };
      const cur = next.macro[d.regionId] ?? {
        regionId: d.regionId,
        supplyIndex: 60,
        priceIndex: 1,
        tariffRate: 0.05,
        routeAvailability: 1,
        activeRouteIds: [],
        stockpiles: { food: 60, materials: 60, fuel: 60, goods: 60 },
        updatedAt: world.time,
      };
      next.macro[d.regionId] = {
        ...cur,
        ...d.patch,
        regionId: d.regionId,
        activeRouteIds: d.patch.activeRouteIds ? [...d.patch.activeRouteIds] : [...cur.activeRouteIds],
        stockpiles: d.patch.stockpiles ? { ...cur.stockpiles, ...d.patch.stockpiles } : { ...cur.stockpiles },
        updatedAt: world.time,
      };
      world.flags[WORLD_ATLAS_FLAG] = next as unknown as Json;
    },
  });

  api.system({
    id: 'core-life.world-atlas-tick',
    every: 1440,
    run(game) {
      stepWorldAtlas(game);
    },
  });
}
