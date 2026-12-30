// Deterministic Universal Universe & World Builder:
// 1. Seeded star-system generator producing real walkable `Ground` definitions with Keplerian orbits.
// 2. Deterministic multi-century History Simulator producing epochs, factions, inventions, treaties, wars & fallen ruins.
// 3. Drop-In Year snapshotter resolving the exact era, domain tracks, surviving polities, ruins & chronicle books at year Y.
// 4. Pack compiler outputting portable, replay-safe, multiplayer-ready `lifesim-pack` JSON (`packToMod` verified).
import type { Id } from '@lifesim/engine';
import {
  TECH_AGES,
  TECH_TIMELINES,
  TECH_TRACKS,
  type Ground,
  type RegionKind,
  type RegionNode,
  type RegionRoute,
  type RegionRouteMode,
  type Star,
  type TechTrack,
} from '@lifesim/mod-core-life';
import type { MagicTheme } from '@lifesim/mod-magic';
import type { WorldHistoryChronicle, WorldHistoryEra, WorldHistoryEvent, WorldHistoryRuin } from './packs';
import { slugify } from './pack-studio';
import type { WorldKitId } from './world-kits';

export type UniverseTone = 'grounded' | 'adventurous' | 'mythic' | 'hard-scifi' | 'cozy';
export type StarPreset = 'earth-like' | 'frontier' | 'arcane-spheres' | 'binary-exotic';
export type UniverseMagicThemeId = 'plain' | 'hearth' | 'circuit' | 'arcane-guild' | 'astral';
export type BodyKind = 'homeworld' | 'lunar' | 'arid' | 'garden' | 'ice' | 'station' | 'arcane-sphere';
export type SpeciesEnclaveId = 'centaur-village' | 'harpy-roost' | 'serpentine-hollow' | 'aquatic-cove' | 'chibi-quarter' | 'giant-hearth';

export interface SpeciesSettlementsConfig {
  mode: 'off' | 'auto' | 'custom';
  hubTradition?: Id;
  enclaves?: SpeciesEnclaveId[];
}

export interface SpeciesEnclaveSpec {
  id: SpeciesEnclaveId;
  label: string;
  scaleTradition: Id;
  speciesIds: readonly string[];
  layout?: string;
  districtNames: readonly string[];
  hallName: string;
  marketName: string;
  description: string;
}

export const SPECIES_ENCLAVES: readonly SpeciesEnclaveSpec[] = [
  {
    id: 'centaur-village',
    label: 'Centaur Pasture',
    scaleTradition: 'centaur-open',
    speciesIds: ['centaur'],
    layout: 'village',
    districtNames: ['Hoofmeadow', 'Bridlerun', 'Pasturegate'],
    hallName: 'Long-Eaves Commons',
    marketName: 'Saddler & Grain Loft',
    description: 'An open-plan plain village with wide doorways, smooth ramps, resting stalls, and backless benches.',
  },
  {
    id: 'harpy-roost',
    label: 'Harpy Roost',
    scaleTradition: 'avian-roost',
    speciesIds: ['harpy-avian', 'anthro-avian'],
    layout: 'village',
    districtNames: ['Galeperch', 'Windspire', 'Highroost'],
    hallName: 'Aeriel Roost Hall',
    marketName: 'Plume & Fletcher Stall',
    description: 'A breezy cliffside roost hamlet with tall wingspan doorways, wide perches, and backless benches.',
  },
  {
    id: 'serpentine-hollow',
    label: 'Serpentine Hollow',
    scaleTradition: 'serpentine-den',
    speciesIds: ['lamia-naga'],
    layout: 'village',
    districtNames: ['Coilhollow', 'Sunstone Den', 'Scalegrove'],
    hallName: 'Warmstone Lounge',
    marketName: 'Silk & Spice Vault',
    description: 'A sheltered den with smooth ramps, low tables, soft coil cushions, and backless benches.',
  },
  {
    id: 'aquatic-cove',
    label: 'Aquatic Cove',
    scaleTradition: 'aquatic-basin',
    speciesIds: ['merfolk', 'cecaelia'],
    layout: 'village',
    districtNames: ['Tidebasin', 'Pearlreach', 'Saltmere'],
    hallName: 'Springwater Hall',
    marketName: 'Kelp & Coral Market',
    description: 'A damp basin settlement with smooth ramps, resting water basins, and backless benches.',
  },
  {
    id: 'chibi-quarter',
    label: 'Chibi Quarter',
    scaleTradition: 'chibi',
    speciesIds: ['human', 'gnome'],
    layout: 'village',
    districtNames: ['Buttonlane', 'Thimbleford', 'Teacup Green'],
    hallName: 'Low-Hearth Cafe',
    marketName: 'Corner Haberdashery',
    description: 'A cozy compact quarter with fitted doors, lower counters, shallower seats, and gentle steps.',
  },
  {
    id: 'giant-hearth',
    label: 'Giant Hearth',
    scaleTradition: 'tall-giant',
    speciesIds: ['giant'],
    layout: 'village',
    districtNames: ['Highgable', 'Timberreach', 'Stonehearth'],
    hallName: 'Tall-Beam Great Hall',
    marketName: 'Anvil & Timber Yard',
    description: 'A lofty settlement built with high doorways, deep seating, and tall workbenches.',
  },
];

export interface UniverseBlueprint {
  id?: string;
  name: string;
  tagline?: string;
  seed: number;
  worldKit: 'modern' | WorldKitId;
  calendarStartYear: number;
  calendarEraSuffix: string;
  historySpanYears: number;
  dropInYear?: number;
  techAge: Id;
  techTimeline: Id;
  techTracks?: Partial<Record<TechTrack, Id>>;
  magicLevel: 'none' | 'rare' | 'common';
  magicThemeId: UniverseMagicThemeId;
  starSystem: {
    enabled: boolean;
    starName?: string;
    starColor?: string;
    planetCount: number;
    preset: StarPreset;
    startBodyIndex?: number;
  };
  tone: UniverseTone;
  /** Default physical scale tradition for generated worlds (`'standard'`, `'chibi'`, `'species-driven'`, `'cosmopolitan'`, or custom). */
  scaleTradition?: string;
  /** Default universe cast figure style (`'match-art'`, `'regular'`, `'chibi-rounded'`, `'chibi-compact'`, or custom preset id). */
  castStyle?: string;
  /** Optional multi-species village/enclave generation alongside the main landing hub. */
  speciesSettlements?: SpeciesSettlementsConfig;
}

export interface GeneratedBody {
  id: string;
  name: string;
  kind: BodyKind;
  ground: Ground;
  districtId: string;
  portId: string;
  outpostPlaceId: string;
  summary: string;
  scaleTradition?: Id;
}

export interface GeneratedStarSystem {
  star: Star;
  bodies: GeneratedBody[];
}

export interface GeneratedFaction {
  id: string;
  slug: string;
  name: string;
  kind: 'guild' | 'council' | 'company' | 'faith' | 'watch' | 'club';
  leadRank: string;
  memberRank: string;
  foundedYear: number;
  fellYear?: number;
  color: { main: string; trim: string };
  ethos: string;
  homeBodyId: string;
  rivalSlug?: string;
}

export interface HistoryChronicle extends WorldHistoryChronicle {
  factions: GeneratedFaction[];
  milestones: { year: number; ageId: Id; track?: TechTrack; label: string }[];
  baseAge: Id;
  baseTimeline: Id;
  baseTracks: Partial<Record<TechTrack, Id>>;
  eraSuffix: string;
}

export interface HistorySnapshot {
  dropInYear: number;
  eraLabel: string;
  ageId: Id;
  tracks: Partial<Record<TechTrack, Id>>;
  survivingFactions: GeneratedFaction[];
  fallenFactions: GeneratedFaction[];
  ruins: WorldHistoryRuin[];
  visibleEvents: WorldHistoryEvent[];
  loreEntries: { id: string; title: string; category: string; body: string }[];
}

export interface CompiledUniverse {
  packId: string;
  packJson: Record<string, unknown>;
  starSystem: GeneratedStarSystem;
  chronicle: HistoryChronicle;
  snapshot: HistorySnapshot;
  summary: {
    bodies: number;
    districts: number;
    places: number;
    factions: number;
    ruins: number;
    loreCount: number;
    ageId: Id;
    timelineId: Id;
    dropInLabel: string;
    districtTraditions: { id: string; name: string; scaleTradition: Id; enclaveId?: SpeciesEnclaveId }[];
    regions: number;
    settlements: number;
    routes: number;
    jobRoles: number;
    regionPreview: { id: string; name: string; kind: RegionKind; parentId?: string; tariffRate: number; playable: boolean }[];
    routePreview: { id: string; fromName: string; toName: string; mode: RegionRouteMode; distanceKm: number; travelMinutes: number }[];
  };
}

/** Built-in custom magic themes emitted into compiled packs when selected. */
const CUSTOM_MAGIC_THEMES: Record<'arcane-guild' | 'astral', MagicTheme> = {
  'arcane-guild': {
    id: 'arcane-guild',
    label: 'Guild Arcana',
    rarity: 'common',
    energy: 'aether',
    craft: 'Arcana',
    schools: { mending: 'Restorative Runes', warding: 'Aegis Wards', elements: 'Conduit Evocation', shadow: 'Umbral Craft' },
    tints: { mending: '#7de0c3', warding: '#72b8ff', elements: '#f2b857', shadow: '#c586ff' },
  },
  astral: {
    id: 'astral',
    label: 'Astral Weaving',
    rarity: 'common',
    energy: 'starlight',
    craft: 'Astral arts',
    schools: { mending: 'Vital Weave', warding: 'Void Wards', elements: 'Solar Motes', shadow: 'Drift Echoes' },
    tints: { mending: '#84f0d8', warding: '#78c6ff', elements: '#ffd56e', shadow: '#9f8fff' },
  },
};

export const UNIVERSE_TEMPLATES: readonly UniverseBlueprint[] = [
  {
    id: 'earth-1969',
    name: 'Space Race 1969',
    tagline: 'Mid-century launch era across Earth, Moon and an orbital station.',
    seed: 1969,
    worldKit: 'modern',
    calendarStartYear: 1969,
    calendarEraSuffix: 'CE',
    historySpanYears: 200,
    techAge: 'digital',
    techTimeline: 'standard',
    magicLevel: 'none',
    magicThemeId: 'plain',
    starSystem: { enabled: true, starName: 'Sol', starColor: '#fff1cc', planetCount: 3, preset: 'earth-like', startBodyIndex: 0 },
    tone: 'grounded',
  },
  {
    id: 'aetherium',
    name: 'Aetherium Realms',
    tagline: 'Arcane-industrial masonry, guild air-lifts and three luminous spheres.',
    seed: 742,
    worldKit: 'medieval',
    calendarStartYear: 742,
    calendarEraSuffix: 'TA',
    historySpanYears: 1200,
    techAge: 'renaissance',
    techTimeline: 'arcane-industrial',
    magicLevel: 'common',
    magicThemeId: 'arcane-guild',
    starSystem: { enabled: true, starName: 'Aurelion', starColor: '#ffe3a8', planetCount: 3, preset: 'arcane-spheres', startBodyIndex: 0 },
    tone: 'mythic',
  },
  {
    id: 'solaria-2140',
    name: 'Solaria 2140',
    tagline: 'Solarpunk timber cities, clean microgrids and greened sister worlds.',
    seed: 2140,
    worldKit: 'modern',
    calendarStartYear: 2140,
    calendarEraSuffix: 'CE',
    historySpanYears: 300,
    techAge: 'connected',
    techTimeline: 'solarpunk',
    magicLevel: 'none',
    magicThemeId: 'plain',
    starSystem: { enabled: true, starName: 'Sol', starColor: '#fff4d4', planetCount: 4, preset: 'earth-like', startBodyIndex: 0 },
    tone: 'cozy',
  },
  {
    id: 'bronze-cradle',
    name: 'Cradle of Bronze',
    tagline: 'Ancient river polities, hearth omens and twelve centuries of chronicles.',
    seed: 1200,
    worldKit: 'medieval',
    calendarStartYear: -1200,
    calendarEraSuffix: 'BCE',
    historySpanYears: 1200,
    techAge: 'ancient',
    techTimeline: 'standard',
    magicLevel: 'rare',
    magicThemeId: 'hearth',
    starSystem: { enabled: false, starName: 'Sun', starColor: '#ffe8b0', planetCount: 1, preset: 'earth-like', startBodyIndex: 0 },
    tone: 'grounded',
  },
  {
    id: 'cinderfall',
    name: 'Cinderfall Frontier',
    tagline: 'Salvaged remnants under a silent orbital relay station.',
    seed: 2094,
    worldKit: 'ruined',
    calendarStartYear: 2094,
    calendarEraSuffix: 'PC',
    historySpanYears: 200,
    techAge: 'medieval',
    techTimeline: 'salvage',
    magicLevel: 'none',
    magicThemeId: 'plain',
    starSystem: { enabled: true, starName: 'Sol', starColor: '#ffdcb8', planetCount: 2, preset: 'frontier', startBodyIndex: 0 },
    tone: 'adventurous',
  },
  {
    id: 'starfarer-sector',
    name: 'Kepler Reach',
    tagline: 'Six charted worlds with an alien garden planet, ice moon and ring station.',
    seed: 2380,
    worldKit: 'sci-fi',
    calendarStartYear: 2380,
    calendarEraSuffix: 'GC',
    historySpanYears: 500,
    techAge: 'starfaring',
    techTimeline: 'standard',
    magicLevel: 'rare',
    magicThemeId: 'circuit',
    starSystem: { enabled: true, starName: 'Kepler-442', starColor: '#d9ecff', planetCount: 6, preset: 'binary-exotic', startBodyIndex: 0 },
    tone: 'hard-scifi',
  },
];

// ---- Seeded Mulberry32 PRNG ---------------------------------------------------------------------

function makeRng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rng: () => number, items: readonly T[]): T => items[Math.floor(rng() * items.length)]!;

const STAR_NAMES = ['Helios', 'Vespera', 'Aurelion', 'Kestrel', 'Lyra', 'Cinder', 'Thales', 'Sable', 'Orpheus', 'Talon'];
const BODY_PREFIX = ['Ver', 'Cal', 'Oph', 'Nor', 'Ser', 'Tal', 'Mar', 'Hel', 'Iri', 'Zeph', 'Pel', 'Kar', 'Bran', 'Luc'];
const BODY_SUFFIX = ['ia', 'on', 'ea', 'is', 'ara', 'os', 'um', 'en', 'or', 'yx'];
const FACTION_ADJ = ['Iron', 'Gilded', 'Silver', 'Sunward', 'High', 'Amber', 'Verdant', 'Stone', 'Obsidian', 'Hollow', 'Brass', 'Coastal'];
const FACTION_NOUN = ['Concord', 'Foundry Guild', 'Archive', 'Watch', 'Syndicate', 'Stewards', 'Choir', 'Charter', 'League', 'Circle'];
const FACTION_COLORS: readonly { main: string; trim: string }[] = [
  { main: '#3c6e8f', trim: '#e6c168' },
  { main: '#8f4738', trim: '#f2dec0' },
  { main: '#467056', trim: '#d9d3a3' },
  { main: '#5b4b7a', trim: '#82d7f0' },
  { main: '#6b5e4c', trim: '#e0a04a' },
  { main: '#3a4b5c', trim: '#cfd6dc' },
];
const FIRST_NAMES = ['Soren', 'Nadia', 'Bram', 'Kira', 'Tessa', 'Milo', 'Juno', 'Darius', 'Linnea', 'Caleb', 'Orla', 'Felix'];
const LAST_NAMES = ['Vance', 'Solis', 'Kessler', 'Okafor', 'Mercer', 'Hale', 'Takahashi', 'Lind', 'Reyes', 'Bauer', 'Ash', 'Croft'];

const formatYear = (year: number, suffix: string): string => `${Math.abs(Math.round(year))} ${suffix || 'CE'}`;

const bodySlug = (name: string, idx: number): string => slugify(name, `world-${idx + 1}`).slice(0, 18) || `world-${idx + 1}`;

// ---- Procedural Star System Generator ----------------------------------------------------------

const PRESET_SPECS: Record<StarPreset, readonly { kind: BodyKind; skyTop: string; skyLow: string; color: string; grass?: string; ring?: string }[]> =
  {
    'earth-like': [
      { kind: 'homeworld', skyTop: '#3c78b8', skyLow: '#bcd7eb', color: '#4c88b8' },
      { kind: 'lunar', skyTop: '#06080f', skyLow: '#181e2c', color: '#a8a7a1' },
      { kind: 'station', skyTop: '#04060d', skyLow: '#131b2b', color: '#b7c2cb' },
      { kind: 'arid', skyTop: '#8f5238', skyLow: '#dfb291', color: '#c46f4e', grass: '#b37a58' },
      { kind: 'ice', skyTop: '#315475', skyLow: '#cfe3f0', color: '#9ccbe2', grass: '#cde3ed' },
      { kind: 'garden', skyTop: '#266b78', skyLow: '#9adbd2', color: '#53a691', grass: '#628a6c' },
    ],
    frontier: [
      { kind: 'homeworld', skyTop: '#566d80', skyLow: '#c2c8c4', color: '#6b7e76' },
      { kind: 'station', skyTop: '#05070e', skyLow: '#171d26', color: '#a6a8a2' },
      { kind: 'arid', skyTop: '#6e4938', skyLow: '#c8a388', color: '#b47b5a', grass: '#9c7d61' },
      { kind: 'lunar', skyTop: '#07090f', skyLow: '#1a202c', color: '#96938c' },
      { kind: 'ice', skyTop: '#2d4760', skyLow: '#adc5d4', color: '#8ab0c7', grass: '#c0d4de' },
    ],
    'arcane-spheres': [
      { kind: 'homeworld', skyTop: '#2c4c7a', skyLow: '#c7b8e6', color: '#6b6cc4' },
      { kind: 'arcane-sphere', skyTop: '#2a2254', skyLow: '#a389d6', color: '#a57be6', ring: '#e8c86e', grass: '#6f5c9e' },
      { kind: 'arcane-sphere', skyTop: '#164552', skyLow: '#79d0d6', color: '#58b8c2', grass: '#4b8f8c' },
      { kind: 'station', skyTop: '#15122b', skyLow: '#3a3466', color: '#d4b468' },
    ],
    'binary-exotic': [
      { kind: 'garden', skyTop: '#1d5870', skyLow: '#94ded3', color: '#4c9c92', grass: '#725c91' },
      { kind: 'station', skyTop: '#04060d', skyLow: '#151c29', color: '#bcc6d0', ring: '#89a7bf' },
      { kind: 'ice', skyTop: '#2a4a70', skyLow: '#bedbf0', color: '#8bc4e0', grass: '#c2deec' },
      { kind: 'arid', skyTop: '#964935', skyLow: '#e8b38f', color: '#d1784f', grass: '#c2835b' },
      { kind: 'lunar', skyTop: '#060811', skyLow: '#151c29', color: '#b4afa4' },
      { kind: 'garden', skyTop: '#245e52', skyLow: '#a2dec0', color: '#60b088', grass: '#4f8c6d', ring: '#d8c28c' },
    ],
  };

function bodyAbout(kind: BodyKind, name: string, starName: string): string {
  switch (kind) {
    case 'homeworld':
      return `${name}, the cradle world orbiting ${starName} with breathable air and temperate seas.`;
    case 'lunar':
      return `${name}, a crisp low-gravity moon scarred with ancient basins and bright ejecta rays.`;
    case 'arid':
      return `${name}, a wind-carved ochre desert world with thin dusty skies and canyon shelters.`;
    case 'garden':
      return `${name}, a lush biosphere world with alien flora, calm breezes and vivid horizons.`;
    case 'ice':
      return `${name}, a frozen ocean moon glazed in pale ridges and crystalline dust.`;
    case 'station':
      return `${name}, a pressurized orbital hub holding docks, walkways and observation decks over the void.`;
    case 'arcane-sphere':
      return `${name}, a luminous floating sphere braided with crystal rings and quiet warded air.`;
  }
}

export function generateStarSystem(bp: UniverseBlueprint): GeneratedStarSystem {
  const rng = makeRng((bp.seed ^ 0x9e3779b9) >>> 0);
  const starName = bp.starSystem.starName?.trim() || pick(rng, STAR_NAMES);
  const starColor = bp.starSystem.starColor || (bp.starSystem.preset === 'binary-exotic' ? '#d9ecff' : '#fff0c8');
  const star: Star = { name: starName, mass: 0.85 + Math.round(rng() * 55) / 100, color: starColor };
  const count = bp.starSystem.enabled ? Math.max(1, Math.min(7, Math.round(bp.starSystem.planetCount || 3))) : 1;
  const specs = PRESET_SPECS[bp.starSystem.preset] ?? PRESET_SPECS['earth-like'];
  const usedNames = new Set<string>();
  const bodies: GeneratedBody[] = [];

  for (let i = 0; i < count; i++) {
    const spec = specs[i % specs.length]!;
    const isStart = i === Math.min(count - 1, Math.max(0, bp.starSystem.startBodyIndex ?? 0));
    let name =
      bp.starSystem.preset === 'earth-like' && i === 0
        ? 'Terra'
        : bp.starSystem.preset === 'earth-like' && i === 1
          ? 'Selene'
          : bp.starSystem.preset === 'earth-like' && i === 2
            ? 'Orbital One'
            : bp.starSystem.preset === 'earth-like' && i === 3
              ? 'Ares'
              : `${pick(rng, BODY_PREFIX)}${pick(rng, BODY_SUFFIX)}`;
    while (usedNames.has(name)) name = `${name} ${i + 1}`;
    usedNames.add(name);

    const id = bodySlug(name, i);
    const kind: BodyKind = i === 0 && bp.worldKit === 'station' ? 'station' : i === 0 && spec.kind !== 'garden' ? 'homeworld' : spec.kind;
    const air: Ground['air'] =
      isStart && bp.worldKit !== 'station'
        ? 'open'
        : kind === 'homeworld' || kind === 'garden' || kind === 'arcane-sphere'
          ? 'open'
          : kind === 'station'
            ? 'kept'
            : kind === 'arid' || kind === 'ice'
              ? 'thin'
              : 'none';
    const pull =
      kind === 'lunar'
        ? 0.22
        : kind === 'ice'
          ? 0.32
          : kind === 'arid'
            ? 0.52
            : kind === 'station'
              ? 0.85
              : kind === 'arcane-sphere'
                ? 0.78
                : kind === 'garden'
                  ? 0.88
                  : 1;
    const kit =
      kind === 'station'
        ? 'station'
        : kind === 'lunar'
          ? 'lunar'
          : kind === 'arid'
            ? 'martian'
            : kind === 'ice'
              ? 'lunar'
              : kind === 'arcane-sphere'
                ? 'fey'
                : kind === 'homeworld' || isStart
                  ? bp.worldKit === 'modern'
                    ? undefined
                    : bp.worldKit
                  : 'otherworld';

    const homeId = bodies[0]?.id;
    const isMoonOrStation = i > 0 && (kind === 'lunar' || kind === 'station') && !!homeId;
    const orbitFarKm = isMoonOrStation ? (kind === 'station' ? 7_500 : 384_000) : Math.round((0.55 + i * 0.45 + rng() * 0.15) * 149_600_000);
    const angle = Math.round(rng() * 100) / 100;
    const chartRadius = i === 0 ? 0 : 12 + i * 16;
    const chartAngle = angle * Math.PI * 2;
    const globes =
      i === 0 && count > 1
        ? [{ color: specs[1]!.color, size: 1.4, way: 0.35, up: 0.42, ...(specs[1]!.ring ? { ring: specs[1]!.ring } : {}) }]
        : isMoonOrStation && bodies[0]
          ? [{ color: bodies[0].ground.seen?.color ?? '#4c88b8', size: 2.2, way: 0.48, up: 0.38 }]
          : undefined;

    const land: Ground['land'] | undefined =
      kind === 'lunar'
        ? { grass: '#8e929b', walls: ['#cfd5dc', '#9ca4ae'], grows: 'none', builds: 'domes', craters: true, wild: [] }
        : kind === 'arid'
          ? { grass: spec.grass ?? '#b37a58', walls: ['#c88864', '#9a6045'], grows: 'none', builds: 'domes', craters: true, wild: [] }
          : kind === 'ice'
            ? { grass: spec.grass ?? '#c0d4de', walls: ['#d8e6ef', '#a8c0cf'], grows: 'crystals', builds: 'domes', craters: true, wild: [] }
            : kind === 'arcane-sphere'
              ? {
                  grass: spec.grass ?? '#5a4e8c',
                  leaves: ['#82c8e8', '#b88cf0'],
                  lights: ['#7ef0dc', '#d4a6ff'],
                  grows: 'crystals',
                  builds: 'spires',
                  wild: ['flitter', 'drift'],
                }
              : spec.grass
                ? {
                    grass: spec.grass,
                    leaves: kind === 'garden' ? ['#58a68e', '#92cf9f'] : ['#a87d59', '#c4996e'],
                    wild: kind === 'garden' ? ['flitter', 'drift'] : ['dustwing'],
                  }
                : undefined;

    const ground: Ground = {
      id,
      name,
      about: bodyAbout(kind, name, starName),
      ...(kit ? { kit } : {}),
      air,
      pull,
      ...(kind === 'station' ? { adrift: true } : {}),
      ...(land ? { land } : {}),
      sky: {
        top: spec.skyTop,
        low: spec.skyLow,
        day: kind === 'station' || kind === 'lunar' ? 0 : 1,
        ...(kind === 'station' || kind === 'lunar' ? { light: 0.45 } : {}),
        ...(globes ? { globes } : {}),
      },
      at: { x: Math.round(Math.cos(chartAngle) * chartRadius * 10) / 10, y: Math.round(Math.sin(chartAngle) * chartRadius * 10) / 10 },
      orbit: isMoonOrStation && homeId ? { around: homeId, far: orbitFarKm, turn: angle } : { around: star, far: orbitFarKm, turn: angle },
      size: kind === 'station' ? 0.5 : kind === 'lunar' ? 1737 : kind === 'ice' ? 2400 : kind === 'arid' ? 3390 : 6371,
      seen: { color: spec.color, ...(spec.ring ? { ring: spec.ring } : {}) },
    };

    const bodyScale: Id | undefined =
      bp.scaleTradition === 'species-driven'
        ? kind === 'station'
          ? 'cosmopolitan'
          : kind === 'arcane-sphere'
            ? 'avian-roost'
            : kind === 'garden'
              ? 'centaur-open'
              : kind === 'ice'
                ? 'aquatic-basin'
                : kind === 'arid'
                  ? 'serpentine-den'
                  : kind === 'lunar'
                    ? 'tall-giant'
                    : 'cosmopolitan'
        : bp.scaleTradition && bp.scaleTradition !== 'standard'
          ? bp.scaleTradition
          : undefined;
    bodies.push({
      id,
      name,
      kind,
      ground,
      districtId: `d-${id}`,
      portId: `port-${id}`,
      outpostPlaceId: `${id}-landing`,
      summary: `${kind.replace('-', ' ')} · ${Math.round(pull * 100)}% g · ${air} air`,
      ...(bodyScale ? { scaleTradition: bodyScale } : {}),
    });
  }

  return { star, bodies };
}

// ---- Deterministic History Simulator -----------------------------------------------------------

const EPOCH_TEMPLATES = [
  { id: 'founding', label: 'Age of Founding', summary: 'First settlements, charters and shared hearth roads took root.' },
  { id: 'expansion', label: 'Age of Expansion', summary: 'Trade networks, guilds and rival polities spread across the frontier.' },
  { id: 'divergence', label: 'Age of Divergence', summary: 'Distinct craft traditions and technologies reshaped daily life.' },
  { id: 'crucible', label: 'The Crucible', summary: 'Strife and shifting alliances toppled old powers and raised new institutions.' },
  { id: 'current', label: 'Age of Renewal', summary: 'Surviving charters look toward new horizons and fresh builds.' },
] as const;

const FACTION_KINDS: readonly GeneratedFaction['kind'][] = ['guild', 'council', 'company', 'faith', 'watch', 'club'];
const LEAD_RANK: Record<GeneratedFaction['kind'], string> = {
  guild: 'master',
  council: 'chair',
  company: 'head',
  faith: 'elder',
  watch: 'captain',
  club: 'organiser',
};
const MEMBER_RANK: Record<GeneratedFaction['kind'], string> = {
  guild: 'journeyman',
  council: 'councillor',
  company: 'partner',
  faith: 'keeper',
  watch: 'guard',
  club: 'regular',
};

export function simulateHistory(bp: UniverseBlueprint, starSystem: GeneratedStarSystem): HistoryChronicle {
  const rng = makeRng((bp.seed ^ 0x517cc1b7) >>> 0);
  const span = Math.max(100, Math.min(5000, Math.round(bp.historySpanYears || 400)));
  const endYear = Math.round(bp.calendarStartYear);
  const startYear = endYear - span;
  const dropInYear = Math.max(startYear, Math.min(endYear, Math.round(bp.dropInYear ?? endYear)));

  const eras: WorldHistoryEra[] = EPOCH_TEMPLATES.map((tpl, i) => {
    const fromYear = Math.round(startYear + (span * i) / EPOCH_TEMPLATES.length);
    const toYear = i === EPOCH_TEMPLATES.length - 1 ? endYear : Math.round(startYear + (span * (i + 1)) / EPOCH_TEMPLATES.length);
    return { id: tpl.id, label: tpl.label, fromYear, toYear, summary: tpl.summary };
  });

  // Generate 5 seeded factions (at least 1 falls into ruin during history so explorers always find ruins).
  const factionCount = 5;
  const usedFactionNames = new Set<string>();
  const factions: GeneratedFaction[] = [];
  for (let i = 0; i < factionCount; i++) {
    let fname = `${pick(rng, FACTION_ADJ)} ${pick(rng, FACTION_NOUN)}`;
    while (usedFactionNames.has(fname)) fname = `${pick(rng, FACTION_ADJ)} ${pick(rng, FACTION_NOUN)}`;
    usedFactionNames.add(fname);
    const slug = slugify(fname, `faction-${i + 1}`).slice(0, 18);
    const kind = FACTION_KINDS[i % FACTION_KINDS.length]!;
    const foundedYear = Math.round(startYear + (i === 0 ? 0 : rng() * span * 0.45));
    const fell = i === factionCount - 1 || (i === factionCount - 2 && rng() < 0.55);
    const fellYear = fell ? Math.round(Math.min(endYear - 15, foundedYear + span * (0.28 + rng() * 0.35))) : undefined;
    const homeBody = starSystem.bodies[i % starSystem.bodies.length]!;
    factions.push({
      id: `f-${slug}`,
      slug,
      name: fname,
      kind,
      leadRank: LEAD_RANK[kind],
      memberRank: MEMBER_RANK[kind],
      foundedYear,
      ...(fellYear !== undefined && fellYear > foundedYear ? { fellYear } : {}),
      color: FACTION_COLORS[i % FACTION_COLORS.length]!,
      ethos: pick(rng, [
        'Preserves ledgers, water works and civic peace.',
        'Champions bold craft, workshops and open trade routes.',
        'Guards old stories, ruins and the turning of the seasons.',
        'Funds expeditions, maps and new frontier outposts.',
        'Keeps the streets lit and negotiates local charters.',
      ]),
      homeBodyId: homeBody.id,
    });
  }
  if (factions.length >= 2) {
    factions[0]!.rivalSlug = factions[1]!.slug;
    factions[1]!.rivalSlug = factions[0]!.slug;
  }

  const events: WorldHistoryEvent[] = [];
  const ruins: WorldHistoryRuin[] = [];
  const eraAt = (y: number) => eras.find((e) => y >= e.fromYear && y <= e.toYear)?.id ?? eras[0]!.id;

  // Founding events.
  for (const f of factions) {
    events.push({
      id: `ev-found-${f.slug}`,
      year: f.foundedYear,
      era: eraAt(f.foundedYear),
      kind: 'founding',
      title: `${f.name} chartered`,
      summary: `Founded on ${starSystem.bodies.find((b) => b.id === f.homeBodyId)?.name ?? bp.name} in ${formatYear(f.foundedYear, bp.calendarEraSuffix)}. ${f.ethos}`,
      factionId: f.id,
      bodyId: f.homeBodyId,
    });
  }

  // Tech / magic milestones marching up to bp.techAge.
  const targetOrder = TECH_AGES.find((a) => a.id === bp.techAge)?.order ?? 60;
  const eligibleAges = TECH_AGES.filter((a) => a.order <= targetOrder);
  const milestones: HistoryChronicle['milestones'] = [];
  eligibleAges.forEach((age, idx) => {
    const frac = eligibleAges.length <= 1 ? 1 : idx / (eligibleAges.length - 1);
    const year = Math.round(startYear + frac * span * 0.92);
    milestones.push({ year, ageId: age.id, label: `${age.label} methods spread` });
    events.push({
      id: `ev-age-${age.id}`,
      year,
      era: eraAt(year),
      kind: 'tech',
      title: `${age.label} breakthrough`,
      summary: age.about,
    });
  });

  if (bp.magicLevel !== 'none') {
    const my = Math.round(startYear + span * (0.2 + rng() * 0.35));
    events.push({
      id: 'ev-magic-accord',
      year: my,
      era: eraAt(my),
      kind: 'magic',
      title: bp.magicLevel === 'common' ? 'Conduit Academies opened' : 'Quiet Hearth Accord signed',
      summary:
        bp.magicLevel === 'common'
          ? 'Practitioners codified wards, conduits and restorative craft into daily civic life.'
          : 'Rare hedge charms were quietly recorded by keepers and village healers.',
    });
  }

  if (starSystem.bodies.length > 1) {
    const sy = Math.round(startYear + span * 0.78);
    events.push({
      id: 'ev-star-chart',
      year: sy,
      era: eraAt(sy),
      kind: 'space',
      title: `First landing on ${starSystem.bodies[1]!.name}`,
      summary: `Expeditions charted paths between ${starSystem.bodies[0]!.name} and ${starSystem.bodies[1]!.name} across the ${starSystem.star.name} system.`,
      bodyId: starSystem.bodies[1]!.id,
    });
  }

  // Wars, treaties & fallen ruins.
  const treatyYear = Math.round(startYear + span * 0.56);
  events.push({
    id: 'ev-treaty',
    year: treatyYear,
    era: eraAt(treatyYear),
    kind: 'treaty',
    title: `Charter of ${starSystem.bodies[0]!.name}`,
    summary: `${factions[0]!.name} and ${factions[1]!.name} agreed on shared weights, roads and safe passage after a decade of dispute.`,
  });

  for (const f of factions) {
    if (f.fellYear === undefined) continue;
    const body = starSystem.bodies.find((b) => b.id === f.homeBodyId) ?? starSystem.bodies[0]!;
    const ruinName = `Ruins of ${f.name.split(' ')[0]} Hall`;
    ruins.push({
      id: `ruin-${f.slug}`,
      name: ruinName,
      formerFaction: f.name,
      fellYear: f.fellYear,
      bodyId: body.id,
      summary: `Weather-worn stones and sealed vaults left when ${f.name} dissolved in ${formatYear(f.fellYear, bp.calendarEraSuffix)}.`,
    });
    events.push({
      id: `ev-fall-${f.slug}`,
      year: f.fellYear,
      era: eraAt(f.fellYear),
      kind: 'fall',
      title: `${f.name} dissolved`,
      summary: `Their seat became ${ruinName}, remembered in local chronicles and salvage tales.`,
      factionId: f.id,
      bodyId: body.id,
    });
  }

  events.sort((a, b) => a.year - b.year);
  return {
    seed: bp.seed,
    startYear,
    dropInYear,
    endYear,
    eras,
    events,
    ruins,
    factions,
    milestones,
    baseAge: bp.techAge,
    baseTimeline: bp.techTimeline,
    baseTracks: { ...(bp.techTracks ?? {}) },
    eraSuffix: bp.calendarEraSuffix || 'CE',
  };
}

export function snapshotHistoryAt(chronicle: HistoryChronicle, rawYear: number): HistorySnapshot {
  const dropInYear = Math.max(chronicle.startYear, Math.min(chronicle.endYear, Math.round(rawYear)));
  const era = chronicle.eras.find((e) => dropInYear >= e.fromYear && dropInYear <= e.toYear) ?? chronicle.eras[chronicle.eras.length - 1]!;
  const reached = chronicle.milestones.filter((m) => m.year <= dropInYear);
  const ageId: Id =
    dropInYear >= chronicle.endYear ? chronicle.baseAge : (reached[reached.length - 1]?.ageId ?? chronicle.milestones[0]?.ageId ?? chronicle.baseAge);

  const tl = TECH_TIMELINES.find((t) => t.id === chronicle.baseTimeline) ?? TECH_TIMELINES[0]!;
  const tracks: Partial<Record<TechTrack, Id>> =
    dropInYear >= chronicle.endYear ? { ...chronicle.baseTracks } : Object.fromEntries(TECH_TRACKS.map((k) => [k, tl.tracks[k] ? ageId : ageId]));

  const survivingFactions = chronicle.factions.filter((f) => f.foundedYear <= dropInYear && (f.fellYear === undefined || f.fellYear > dropInYear));
  const fallenFactions = chronicle.factions.filter((f) => f.fellYear !== undefined && f.fellYear <= dropInYear);
  const ruins = chronicle.ruins.filter((r) => r.fellYear <= dropInYear);
  const visibleEvents = chronicle.events.filter((e) => e.year <= dropInYear);

  const loreEntries: HistorySnapshot['loreEntries'] = [
    {
      id: 'chronicle-overview',
      title: `Chronicle (${formatYear(chronicle.startYear, chronicle.eraSuffix)}–${formatYear(dropInYear, chronicle.eraSuffix)})`,
      category: 'History',
      body: visibleEvents
        .slice(-6)
        .map((e) => `${formatYear(e.year, chronicle.eraSuffix)}: ${e.title} — ${e.summary}`)
        .join(' '),
    },
    ...chronicle.eras
      .filter((e) => e.fromYear <= dropInYear)
      .slice(-3)
      .map((e) => ({
        id: `era-${e.id}`,
        title: e.label,
        category: 'Era',
        body: `${formatYear(e.fromYear, chronicle.eraSuffix)} to ${formatYear(Math.min(e.toYear, dropInYear), chronicle.eraSuffix)}. ${e.summary}`,
      })),
    ...ruins.map((r) => ({
      id: r.id,
      title: r.name,
      category: 'Ruins',
      body: r.summary,
    })),
  ];

  return {
    dropInYear,
    eraLabel: era.label,
    ageId,
    tracks,
    survivingFactions,
    fallenFactions,
    ruins,
    visibleEvents,
    loreEntries,
  };
}

// ---- Multi-Species Enclave Selection -----------------------------------------------------------

export function resolveSelectedEnclaves(bp: UniverseBlueprint): readonly SpeciesEnclaveSpec[] {
  const cfg = bp.speciesSettlements;
  if (cfg?.mode === 'off') return [];
  if (cfg?.mode === 'custom') {
    const wanted = new Set<SpeciesEnclaveId>(cfg.enclaves ?? []);
    return SPECIES_ENCLAVES.filter((e) => wanted.has(e.id));
  }
  const autoEnabled = cfg?.mode === 'auto' || (!cfg && (bp.scaleTradition === 'species-driven' || bp.scaleTradition === 'cosmopolitan'));
  if (!autoEnabled) return [];

  const enclaveRng = makeRng((bp.seed ^ 0x7f4a7c15) >>> 0);
  let pool: SpeciesEnclaveId[];
  if (bp.tone === 'cozy') {
    pool = ['chibi-quarter', 'centaur-village', 'harpy-roost', 'aquatic-cove', 'serpentine-hollow', 'giant-hearth'];
  } else if (bp.tone === 'mythic' || bp.worldKit === 'medieval') {
    pool = ['centaur-village', 'harpy-roost', 'serpentine-hollow', 'aquatic-cove', 'giant-hearth', 'chibi-quarter'];
  } else if (bp.tone === 'hard-scifi' || bp.worldKit === 'sci-fi' || bp.worldKit === 'station') {
    pool = ['harpy-roost', 'aquatic-cove', 'serpentine-hollow', 'centaur-village', 'chibi-quarter', 'giant-hearth'];
  } else {
    pool = ['centaur-village', 'harpy-roost', 'serpentine-hollow', 'aquatic-cove', 'chibi-quarter', 'giant-hearth'];
  }
  // Shuffle deterministically within the prioritized pool so tone/kit biases the top choices.
  const ranked = pool
    .map((id, idx) => ({ id, score: idx * 0.35 + enclaveRng() }))
    .sort((a, b) => a.score - b.score)
    .map((item) => item.id);
  const count = 2 + Math.floor(enclaveRng() * 2); // 2 or 3 enclaves
  const picked = new Set(ranked.slice(0, count));
  return SPECIES_ENCLAVES.filter((e) => picked.has(e.id));
}

// ---- Universe -> lifesim-pack JSON Compiler ----------------------------------------------------

export function compileUniversePack(bp: UniverseBlueprint): CompiledUniverse {
  const starSystem = generateStarSystem(bp);
  const chronicle = simulateHistory(bp, starSystem);
  const snapshot = snapshotHistoryAt(chronicle, bp.dropInYear ?? bp.calendarStartYear);
  const rng = makeRng((bp.seed ^ 0x2545f491) >>> 0);
  const selectedEnclaves = resolveSelectedEnclaves(bp);
  const enclaveRng = makeRng((bp.seed ^ 0x3c6ef372) >>> 0);
  const hasSpeciesMix = selectedEnclaves.length > 0 || bp.scaleTradition === 'cosmopolitan' || bp.scaleTradition === 'species-driven';

  const baseSlug = slugify(bp.id || bp.name || 'custom-world', 'universe').slice(0, 20);
  const packId = `u-${baseSlug}-${Math.abs(Math.round(bp.seed)) % 10000}`;
  const startIdx = Math.min(starSystem.bodies.length - 1, Math.max(0, bp.starSystem.startBodyIndex ?? 0));
  const startBody = starSystem.bodies[startIdx]!;
  const isMultiBody = starSystem.bodies.length > 1;
  const ageDef = TECH_AGES.find((a) => a.id === snapshot.ageId) ?? TECH_AGES.find((a) => a.id === 'connected')!;
  const tlDef = TECH_TIMELINES.find((t) => t.id === bp.techTimeline) ?? TECH_TIMELINES[0]!;

  const conflicts: string[] = [];
  if (bp.magicLevel === 'none') conflicts.push('magic');
  if (!isMultiBody && bp.worldKit !== 'station' && bp.worldKit !== 'otherworld') conflicts.push('spacecraft');
  const order = ageDef.order;
  if (order < 50) conflicts.push('internet', 'phone', 'drones');
  if (order < 30) conflicts.push('power');

  const requires: Record<string, string> = { 'core-life': '^0.3.2', social: '^0.2.0', work: '^0.1.0' };
  if (isMultiBody) requires.spacecraft = '^0.1.0';
  if (bp.magicLevel !== 'none') requires.magic = '^0.1.0';

  const layout = bp.worldKit === 'medieval' ? 'village' : undefined;
  const hubTradition: Id | undefined =
    selectedEnclaves.length > 0
      ? (bp.speciesSettlements?.hubTradition ??
        (bp.scaleTradition === 'cosmopolitan' || bp.scaleTradition === 'species-driven' ? 'cosmopolitan' : (bp.scaleTradition ?? 'standard')))
      : startBody.scaleTradition;
  const districts: Record<string, unknown>[] = [
    {
      id: startBody.districtId,
      name: `${startBody.name} Landing`,
      x: 0,
      y: 0,
      ...(layout ? { layout } : {}),
      ...(isMultiBody ? { ground: startBody.ground.id } : {}),
      ...(hubTradition ? { scaleTradition: hubTradition } : {}),
      description: startBody.ground.about,
    },
    ...starSystem.bodies
      .filter((b) => b.id !== startBody.id)
      .map((b, i) => ({
        id: b.districtId,
        name: `${b.name} Outpost`,
        x: (i + 1) * 2.5,
        y: 0.5,
        ...(isMultiBody ? { ground: b.ground.id } : {}),
        ...(b.scaleTradition ? { scaleTradition: b.scaleTradition } : {}),
        description: b.ground.about,
      })),
  ];

  const districtTraditions: CompiledUniverse['summary']['districtTraditions'] = districts.map((d) => ({
    id: String(d.id),
    name: String(d.name),
    scaleTradition: typeof d.scaleTradition === 'string' ? d.scaleTradition : 'standard',
  }));

  const ENCLAVE_OFFSETS: readonly (readonly [number, number])[] = [
    [1.4, 0],
    [-1.4, 0],
    [0, 1.4],
    [1.4, 1.4],
    [-1.4, 1.4],
    [0, -1.4],
  ];
  const enclaveDistrictIds: string[] = [];
  const enclavePlaces: Record<string, unknown>[] = [];
  const enclavePeople: Record<string, unknown>[] = [];
  const enclaveTies: { a: string; b: string; familiarity: number; affection: number }[] = [];

  selectedEnclaves.forEach((enclave, idx) => {
    const [ox, oy] = ENCLAVE_OFFSETS[idx % ENCLAVE_OFFSETS.length]!;
    const distId = `${startBody.districtId}-${enclave.id}`;
    const distName = enclave.districtNames[Math.floor(enclaveRng() * enclave.districtNames.length)] ?? enclave.label;
    enclaveDistrictIds.push(distId);
    districts.push({
      id: distId,
      name: distName,
      x: ox,
      y: oy,
      ...(enclave.layout || layout ? { layout: enclave.layout ?? layout } : {}),
      ...(isMultiBody ? { ground: startBody.ground.id } : {}),
      scaleTradition: enclave.scaleTradition,
      description: enclave.description,
    });
    districtTraditions.push({
      id: distId,
      name: distName,
      scaleTradition: enclave.scaleTradition,
      enclaveId: enclave.id,
    });

    const slug = enclave.id;
    const hallId = `${packId}.${slug}-hall`;
    const marketId = `${packId}.${slug}-market`;
    const homesId = `${packId}.${slug}-homes`;
    enclavePlaces.push(
      {
        id: hallId,
        name: enclave.hallName,
        district: distId,
        kind: 'cafe',
        viewpoint: 'interior',
        tags: ['cafe', 'bar', 'shop:groceries'],
        description: enclave.description,
        hours: { open: '06:00', close: '23:00', days: 'daily' },
        public: true,
        rooms: [
          {
            id: 'main',
            name: enclave.hallName,
            kind: 'cafe',
            description: enclave.description,
            tags: ['cafe', 'bar'],
          },
          {
            id: 'upper',
            name: 'Upper Gallery',
            kind: 'lounge',
            level: 1,
            stairs: 'main',
            description: `An upper floor shaped for ${enclave.label.toLowerCase()} visitors.`,
            tags: ['lounge'],
          },
        ],
      },
      {
        id: marketId,
        name: enclave.marketName,
        district: distId,
        kind: 'shop',
        viewpoint: 'interior',
        tags: ['shop:gear', 'workshop'],
        description: `Tools, seating, and crafts built for ${enclave.label.toLowerCase()} residents.`,
        hours: { open: '07:00', close: '19:00', days: 'daily' },
        public: true,
      },
      {
        id: homesId,
        name: `${distName} Homes`,
        district: distId,
        kind: 'home',
        tags: ['home'],
        description: `Homes across ${distName}.`,
        public: false,
        hidden: true,
      },
    );

    const rIds: string[] = [];
    for (let j = 0; j < 2; j++) {
      const sp = enclave.speciesIds[j % enclave.speciesIds.length]!;
      const rId = `${packId}.${slug}-r${j + 1}`;
      rIds.push(rId);
      const first = FIRST_NAMES[(Math.floor(enclaveRng() * FIRST_NAMES.length) + j) % FIRST_NAMES.length]!;
      const last = LAST_NAMES[(Math.floor(enclaveRng() * LAST_NAMES.length) + idx) % LAST_NAMES.length]!;
      enclavePeople.push({
        id: rId,
        name: `${first} ${last}`,
        descriptor: `a ${enclave.label.toLowerCase()} resident of ${distName}`,
        pronouns: (['she', 'he', 'they'] as const)[(idx + j) % 3]!,
        age: 22 + Math.floor(enclaveRng() * 28),
        traits: [enclaveRng() > 0.5 ? 'warm' : 'curious'],
        home: homesId,
        bio: `Lives in ${distName}, a ${enclave.label.toLowerCase()} settlement neighbouring ${startBody.name}.`,
        facts: [`Makes their home in ${distName}`],
        secrets: [],
        money: { income: 140 + j * 15, rent: 30, savings: 250 + j * 40 },
        speciesModel: sp,
        ...(enclave.scaleTradition === 'chibi' && sp === 'human' ? { scaleTradition: 'chibi' } : {}),
        routine: [
          {
            days: 'daily',
            from: '07:00',
            to: '21:00',
            at: j === 0 ? hallId : marketId,
            doing: j === 0 ? 'welcoming visitors in the hall' : 'tending the local stall',
          },
        ],
      });
    }
    if (rIds.length === 2) {
      enclaveTies.push({ a: rIds[0]!, b: rIds[1]!, familiarity: 70, affection: 55 });
    }
  });

  const passageDistrict = `${packId}-orbit`;
  if (isMultiBody) {
    districts.push({
      id: passageDistrict,
      name: 'Open Transit',
      x: 0,
      y: 4,
      ground: startBody.ground.id,
      description: `Between worlds around ${starSystem.star.name}.`,
    });
  }

  const homePlace = `${packId}.home`;
  const archivePlace = `${packId}.archive`;
  const tavernPlace = `${packId}.hall`;
  const marketPlace = `${packId}.market`;
  const ruinPlace = `${packId}.ruins`;
  const homesPlace = `${packId}.homes`;
  const shipPlace = `${packId}.vessel`;

  const modernPlumbing = order >= 40;
  const places: Record<string, unknown>[] = [
    {
      id: homePlace,
      name: bp.worldKit === 'station' ? 'Cabin 4B' : bp.worldKit === 'medieval' ? 'Your Timber House' : 'Your Quarters',
      district: startBody.districtId,
      kind: 'home',
      viewpoint: 'interior',
      tags: ['home', 'bed', 'kitchen', ...(modernPlumbing ? ['shower', 'tv'] : ['no-wiring', 'no-pipes'])],
      description: `Your home on ${startBody.name} in ${formatYear(snapshot.dropInYear, bp.calendarEraSuffix)}.`,
      public: false,
    },
    {
      id: archivePlace,
      name: `${startBody.name} Chronicle Hall`,
      district: startBody.districtId,
      kind: 'library',
      viewpoint: 'interior',
      tags: ['library', 'study:skill.charisma', ...(isMultiBody ? ['helm', 'launch-site', 'breathers'] : [])],
      description: `Ledgers, maps and history books preserving the chronicle of ${bp.name}.`,
      hours: { open: '08:00', close: '21:00', days: 'daily' },
      public: true,
    },
    {
      id: tavernPlace,
      name: bp.worldKit === 'sci-fi' || bp.worldKit === 'station' ? 'Starlight Mess' : 'The Crossroads Hall',
      district: startBody.districtId,
      kind: 'cafe',
      viewpoint: 'interior',
      tags: ['cafe', 'bar', 'shop:groceries'],
      description: `Where locals swap news about ${snapshot.eraLabel} over warm bowls and tea.`,
      hours: { open: '06:00', close: '23:00', days: 'daily' },
      public: true,
    },
    {
      id: marketPlace,
      name: `${startBody.name} Supply & Craft`,
      district: startBody.districtId,
      kind: 'shop',
      viewpoint: 'interior',
      tags: ['shop:gear', 'shop:smith', 'workshop'],
      description: 'Tools, parts and materials tuned to the local era and timeline.',
      hours: { open: '07:00', close: '19:00', days: 'daily' },
      public: true,
    },
    {
      id: ruinPlace,
      name: snapshot.ruins[0]?.name ?? 'Old Boundary Stones',
      district: startBody.districtId,
      kind: 'park',
      viewpoint: 'exterior',
      tags: ['park', 'outdoors'],
      description: snapshot.ruins[0]?.summary ?? `Quiet stones standing since the ${snapshot.eraLabel}.`,
      public: true,
    },
    {
      id: homesPlace,
      name: 'Local Residences',
      district: startBody.districtId,
      kind: 'home',
      tags: ['home'],
      description: 'Neighbouring homes across the landing settlement.',
      public: false,
      hidden: true,
    },
    ...enclavePlaces,
    ...starSystem.bodies
      .filter((b) => b.id !== startBody.id)
      .map((b) => ({
        id: b.outpostPlaceId.startsWith(`${packId}.`) ? b.outpostPlaceId : `${packId}.${b.id}-outpost`,
        name: `${b.name} Landing Hub`,
        district: b.districtId,
        kind: b.kind === 'station' ? 'office' : 'park',
        viewpoint: b.kind === 'station' ? 'interior' : 'exterior',
        tags: ['outdoors', 'park', 'safe-house', 'launch-site', 'breathers'],
        description: b.ground.about,
        public: true,
      })),
  ];

  // Rewrite outpostPlaceId references cleanly with packId prefix.
  const portStopFor = (b: GeneratedBody) => (b.id === startBody.id ? archivePlace : `${packId}.${b.id}-outpost`);

  if (isMultiBody) {
    places.push({
      id: shipPlace,
      name: `${bp.name} Cutter`,
      district: passageDistrict,
      kind: 'home',
      viewpoint: 'interior',
      tags: ['home', 'bed', 'kitchen', 'helm'],
      description: `A compact vessel built to cross between worlds orbiting ${starSystem.star.name}.`,
      public: false,
      rooms: [
        {
          id: 'helm',
          name: 'Helm Deck',
          kind: 'study',
          description: 'Navigation charts, orbital plotters and throttle controls.',
          tags: ['helm'],
        },
        {
          id: 'bunk',
          name: 'Crew Quarters',
          kind: 'bedroom',
          description: 'Two bunks, a fold-out table and stowage lockers.',
          tags: ['bed', 'kitchen'],
        },
      ],
    });
  }

  // Residents (5) linked to surviving factions.
  const people: Record<string, unknown>[] = [];
  const usedPeople = new Set<string>();
  const spots = [archivePlace, tavernPlace, marketPlace, ruinPlace, tavernPlace];
  const HUB_MIX_SPECIES = ['human', 'elf', 'human', 'kemonomimi', 'elf'] as const;
  for (let i = 0; i < 5; i++) {
    const full = `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;
    const pid = `${packId}.p${i + 1}`;
    if (usedPeople.has(pid)) continue;
    usedPeople.add(pid);
    people.push({
      id: pid,
      name: full,
      descriptor: `a local resident of ${startBody.name}`,
      pronouns: (['she', 'he', 'they'] as const)[i % 3]!,
      age: 23 + Math.floor(rng() * 32),
      traits: [pick(rng, ['curious', 'warm', 'hardworking', 'bookish', 'easygoing', 'ambitious'])],
      home: homesPlace,
      bio: `Lives and works in ${startBody.name} during the ${snapshot.eraLabel}.`,
      facts: [`Remembers the events of ${snapshot.eraLabel}`, `Can point you toward ${snapshot.ruins[0]?.name ?? 'the archive'}`],
      secrets: [],
      money: { income: 140 + i * 20, rent: 30, savings: 240 + i * 50 },
      ...(hasSpeciesMix ? { speciesModel: HUB_MIX_SPECIES[i % HUB_MIX_SPECIES.length]! } : {}),
      routine: [{ days: 'daily', from: '08:00', to: '18:00', at: spots[i]!, doing: 'attending local duties' }],
    });
  }
  people.push(...enclavePeople);

  const ties = [
    { a: `${packId}.p1`, b: `${packId}.p2`, familiarity: 60, affection: 50 },
    { a: `${packId}.p2`, b: `${packId}.p3`, familiarity: 50, affection: 45 },
    { a: `${packId}.p3`, b: `${packId}.p4`, familiarity: 55, affection: 40 },
    ...enclaveTies,
  ];

  // Factions & governing area (using only surviving factions at dropInYear).
  const activeFactions = snapshot.survivingFactions.slice(0, 4);
  const factions = activeFactions.map((f, idx) => ({
    id: `${packId}.${f.slug}`,
    name: f.name,
    kind: f.kind,
    about: f.ethos,
    seat: spots[idx % spots.length]!,
    colors: f.color,
    members: {
      [`${packId}.p${(idx % 5) + 1}`]: f.leadRank,
      [`${packId}.p${((idx + 1) % 5) + 1}`]: f.memberRank,
    },
    joins: 'open',
    purse: 300 + idx * 120,
    ...(f.rivalSlug && activeFactions.some((x) => x.slug === f.rivalSlug) ? { toward: { [`${packId}.${f.rivalSlug}`]: -35 } } : {}),
  }));

  const areas = factions.length
    ? [
        {
          id: `${packId}.polity`,
          name: `${startBody.name} Charter`,
          level: bp.worldKit === 'medieval' ? 'realm' : isMultiBody ? 'colony' : 'city',
          about: `Governing body of ${startBody.name} in ${formatYear(snapshot.dropInYear, bp.calendarEraSuffix)}.`,
          districts: [startBody.districtId, ...enclaveDistrictIds],
          government: factions[0]!.id,
          chosen: 'vote',
          laws: { tax: 'fair', works: 'some', order: 'fair', arms: 'fair', curfew: 'none', relief: 'none' },
        },
      ]
    : [];

  const lore = snapshot.loreEntries.map((l) => ({
    id: `${packId}.${l.id}`,
    title: l.title,
    category: l.category,
    body: l.body,
  }));

  // World Atlas hierarchy & inter-settlement routes (every ID starts with `${packId}.` for packToMod compliance).
  const defaultRouteMode: RegionRouteMode =
    bp.worldKit === 'medieval' || bp.worldKit === 'primitive'
      ? 'trail'
      : bp.worldKit === 'industrial' || bp.worldKit === 'steampunk'
        ? 'rail'
        : bp.worldKit === 'arcane' || bp.worldKit === 'fey'
          ? 'portal'
          : bp.worldKit === 'sci-fi' || bp.worldKit === 'station'
            ? 'space'
            : 'road';
  const secondaryRouteMode: RegionRouteMode =
    defaultRouteMode === 'trail' ? 'water' : defaultRouteMode === 'rail' ? 'road' : defaultRouteMode === 'space' ? 'air' : 'rail';
  const regions: RegionNode[] = [];
  const regionRoutes: RegionRoute[] = [];
  const bodySettlementId = new Map<string, string>();
  const bodyRegionId = new Map<string, string>();

  starSystem.bodies.forEach((b, idx) => {
    const bSlug = slugify(b.id) || `b${idx}`;
    const planetId = `${packId}.planet.${bSlug}`;
    const countryId = `${packId}.country.${bSlug}`;
    const regionId = `${packId}.region.${bSlug}`;
    const settlementId = `${packId}.settlement.${bSlug}`;
    const tariff = Math.round((bp.worldKit === 'primitive' ? 0 : 0.04 + (idx % 3) * 0.02) * 1000) / 1000;
    const bodyDistrictIds = b.id === startBody.id && isMultiBody ? [b.districtId, passageDistrict] : [b.districtId];
    bodySettlementId.set(b.id, settlementId);
    bodyRegionId.set(b.id, regionId);

    regions.push(
      {
        id: planetId,
        name: b.name,
        kind: 'planet',
        ...(isMultiBody ? { groundId: b.ground.id } : {}),
        ...(b.ground.at ? { coords: { x: b.ground.at.x, y: b.ground.at.y } } : {}),
      },
      {
        id: countryId,
        name: `${b.name} Charter`,
        kind: 'country',
        parentId: planetId,
        ...(isMultiBody ? { groundId: b.ground.id } : {}),
        governance: { polity: activeFactions[0]?.name ?? `${b.name} Charter`, tariffRate: tariff },
      },
      {
        id: regionId,
        name: `${b.name} Reach`,
        kind: 'region',
        parentId: countryId,
        ...(isMultiBody ? { groundId: b.ground.id } : {}),
        governance: { polity: `${b.name} Reach`, tariffRate: tariff },
      },
      {
        id: settlementId,
        name: `${b.name} Landing`,
        kind: 'settlement',
        parentId: regionId,
        ...(isMultiBody ? { groundId: b.ground.id } : {}),
        districtIds: bodyDistrictIds,
        coords: { x: idx * 24, y: 0 },
        governance: {
          polity: activeFactions[0]?.name ?? `${b.name} Landing`,
          ...(areas.length && b.id === startBody.id ? { lawAreaId: `${packId}.polity` } : {}),
          tariffRate: tariff,
        },
      },
    );
  });

  const startSettlementId = bodySettlementId.get(startBody.id)!;
  const startRegionId = bodyRegionId.get(startBody.id)!;

  selectedEnclaves.forEach((enclave, idx) => {
    const eSlug = slugify(enclave.id);
    const eSettlementId = `${packId}.settlement.enclave-${eSlug}`;
    const distId = `${startBody.districtId}-${enclave.id}`;
    const distName = districtTraditions.find((d) => d.id === distId)?.name ?? enclave.label;
    const [ox, oy] = ENCLAVE_OFFSETS[idx % ENCLAVE_OFFSETS.length]!;
    const distKm = Math.max(8, Math.round(Math.hypot(ox, oy) * 14));
    const tariff = Math.round((0.04 + (idx % 3) * 0.015) * 1000) / 1000;
    regions.push({
      id: eSettlementId,
      name: distName,
      kind: 'settlement',
      parentId: startRegionId,
      ...(isMultiBody ? { groundId: startBody.ground.id } : {}),
      districtIds: [distId],
      coords: { x: Math.round(ox * 10), y: Math.round(oy * 10) },
      governance: { polity: distName, tariffRate: tariff },
    });
    regionRoutes.push({
      id: `${packId}.route.enclave-${eSlug}`,
      from: startSettlementId,
      to: eSettlementId,
      mode: defaultRouteMode === 'space' ? 'road' : defaultRouteMode,
      distanceKm: distKm,
      travelMinutes: Math.max(15, Math.round(distKm * 2)),
      freightCapacity: defaultRouteMode === 'trail' ? 45 : 220,
      active: true,
    });
  });

  if (isMultiBody) {
    starSystem.bodies
      .filter((b) => b.id !== startBody.id)
      .forEach((b, idx) => {
        const bSlug = slugify(b.id) || `b${idx}`;
        const toId = bodySettlementId.get(b.id)!;
        const distKm = 240 + idx * 180;
        regionRoutes.push({
          id: `${packId}.route.body-${bSlug}`,
          from: startSettlementId,
          to: toId,
          mode: 'space',
          distanceKm: distKm,
          travelMinutes: Math.max(30, Math.round(distKm / 10)),
          freightCapacity: 360,
          active: true,
        });
      });
  } else if (selectedEnclaves.length === 0) {
    const neighborPairs: [string, number, RegionRouteMode][] = [
      ['Northford', 22, defaultRouteMode],
      ['Eastwick', 48, secondaryRouteMode],
    ];
    neighborPairs.forEach(([nbName, distKm, mode], idx) => {
      const nbSlug = slugify(nbName);
      const nbId = `${packId}.settlement.neighbor-${nbSlug}`;
      regions.push({
        id: nbId,
        name: nbName,
        kind: 'settlement',
        parentId: startRegionId,
        districtIds: [],
        coords: { x: idx === 0 ? 18 : -24, y: idx === 0 ? -12 : 18 },
        governance: { polity: nbName, tariffRate: Math.round((0.05 + idx * 0.02) * 1000) / 1000 },
      });
      regionRoutes.push({
        id: `${packId}.route.neighbor-${nbSlug}`,
        from: startSettlementId,
        to: nbId,
        mode,
        distanceKm: distKm,
        travelMinutes: Math.max(20, Math.round(distKm * (mode === 'trail' ? 12 : mode === 'water' ? 3 : 1.5))),
        freightCapacity: mode === 'trail' ? 45 : mode === 'rail' ? 480 : 220,
        active: true,
      });
    });
  }

  const regionNameById = new Map(regions.map((r) => [r.id, r.name]));
  const settlements = regions.filter((r) => r.kind === 'settlement');
  const regionPreview = settlements.map((s) => ({
    id: s.id,
    name: s.name,
    kind: s.kind,
    ...(s.parentId ? { parentId: s.parentId } : {}),
    tariffRate: s.governance?.tariffRate ?? 0,
    playable: (s.districtIds?.length ?? 0) > 0,
  }));
  const routePreview = regionRoutes.map((rt) => ({
    id: rt.id,
    fromName: regionNameById.get(rt.from) ?? rt.from,
    toName: regionNameById.get(rt.to) ?? rt.to,
    mode: rt.mode,
    distanceKm: rt.distanceKm,
    travelMinutes: rt.travelMinutes,
  }));

  const customTheme = bp.magicThemeId === 'arcane-guild' || bp.magicThemeId === 'astral' ? CUSTOM_MAGIC_THEMES[bp.magicThemeId] : undefined;

  const jobRoles = [
    {
      id: `${packId}.role.local-wright`,
      title: bp.worldKit === 'primitive' ? 'Toolmaker' : bp.worldKit === 'sci-fi' || bp.worldKit === 'station' ? 'Systems Tech' : 'Local Wright',
      description: `Maintain tools, fittings, and workshops on ${startBody.name}.`,
      employmentModes: ['shift', 'freelance', 'owner'],
      playModes: ['hands-on', 'queued', 'managed'],
      tasks: [
        { id: 'prep', label: 'Prep stock', verbId: 'interact.workshop', minutes: 40, skillId: 'skill.making', weight: 1.0 },
        { id: 'build', label: 'Build & mend', verbId: 'interact.station', minutes: 50, skillId: 'skill.making', weight: 1.2 },
      ],
      wagePerHour: 19,
      freelancePay: 45,
      ownerMarginPct: 0.25,
      workplaceId: marketPlace,
      hireSlots: 3,
    },
    {
      id: `${packId}.role.route-courier`,
      title:
        bp.worldKit === 'sci-fi' || bp.worldKit === 'station'
          ? 'Shuttle Courier'
          : bp.worldKit === 'medieval' || bp.worldKit === 'primitive'
            ? 'Trail Runner'
            : 'Route Courier',
      description: `Carry manifests and goods between settlements along ${defaultRouteMode} routes.`,
      employmentModes: ['shift', 'freelance'],
      playModes: ['hands-on', 'queued', 'managed'],
      tasks: [
        { id: 'pack', label: 'Load manifest', verbId: 'deck.hitch', minutes: 20, skillId: 'skill.fitness', weight: 0.9 },
        { id: 'run', label: 'Travel route', verbId: 'atlas.travel-region', minutes: 55, weight: 1.25 },
      ],
      wagePerHour: 17,
      freelancePay: 40,
      workplaceId: tavernPlace,
      hireSlots: 4,
    },
  ];

  const packJson: Record<string, unknown> = {
    format: 'lifesim-pack',
    id: packId,
    name: bp.name.trim() || 'Untitled Universe',
    version: '0.1.0',
    description:
      bp.tagline?.trim() ||
      `${ageDef.label}${tlDef.id !== 'standard' ? ` · ${tlDef.badge ?? tlDef.label}` : ''} universe in ${formatYear(snapshot.dropInYear, bp.calendarEraSuffix)}.`,
    world: true,
    requires,
    ...(conflicts.length ? { conflicts } : {}),
    ...(bp.worldKit !== 'modern' ? { worldKit: bp.worldKit } : {}),
    techAge: snapshot.ageId,
    techTimeline: bp.techTimeline,
    ...(Object.keys(snapshot.tracks).length ? { techTracks: snapshot.tracks } : {}),
    calendar: {
      startYear: snapshot.dropInYear,
      eraSuffix: bp.calendarEraSuffix || 'CE',
      label: `${bp.name} (${snapshot.eraLabel})`,
    },
    ...(isMultiBody ? { grounds: starSystem.bodies.map((b) => b.ground) } : {}),
    ...(isMultiBody
      ? {
          ports: starSystem.bodies.map((b) => ({
            id: `${packId}.${b.portId}`,
            label: b.name,
            district: b.districtId,
            stop: portStopFor(b),
            arriving: `Touchdown at ${b.name}. ${b.ground.about}`,
          })),
          ships: [{ id: shipPlace, passage: passageDistrict, helm: 'helm', speed: 1 }],
        }
      : {}),
    ...(customTheme ? { magicTheme: customTheme } : {}),
    ...(bp.magicLevel !== 'none' ? { magicLevel: bp.magicLevel } : {}),
    history: {
      seed: chronicle.seed,
      startYear: chronicle.startYear,
      dropInYear: snapshot.dropInYear,
      endYear: chronicle.endYear,
      eras: chronicle.eras,
      events: snapshot.visibleEvents,
      ruins: snapshot.ruins,
    },
    districts,
    places,
    people,
    ties,
    factions,
    areas,
    regions,
    regionRoutes,
    jobRoles,
    lore,
    items: [
      {
        id: `${packId}.ration`,
        label: 'Local meal pack',
        price: 5,
        tags: ['food', 'snack', 'sold:groceries'],
        effects: { stats: { 'need.food': 32, 'need.fun': 4 } },
        description: `Everyday fare on ${startBody.name}.`,
      },
      {
        id: `${packId}.chronicle-copy`,
        label: 'Pocket chronicle',
        price: 8,
        tags: ['book', 'sold:gear'],
        effects: { stats: { 'need.fun': 10 } },
        description: `A bound summary of ${bp.name} up to ${formatYear(snapshot.dropInYear, bp.calendarEraSuffix)}.`,
      },
    ],
    jobs: [
      {
        id: `${packId}.archivist`,
        title: 'Chronicle Keeper',
        place: archivePlace,
        wage: 11,
        shifts: [{ days: 'weekdays', from: '09:00', to: '17:00' }],
        skill: 'skill.charisma',
        hiring: 0.85,
        description: 'Copy maps, ledgers and star charts inside the Chronicle Hall.',
      },
      {
        id: `${packId}.steward`,
        title: 'Hall Steward',
        place: tavernPlace,
        wage: 9,
        shifts: [{ days: 'daily', from: '08:00', to: '16:00' }],
        skill: 'skill.cooking',
        hiring: 0.9,
        description: 'Keep the tea warm and trade news with travellers.',
      },
      {
        id: `${packId}.wright`,
        title: 'Supply Wright',
        place: marketPlace,
        wage: 12,
        shifts: [{ days: 'daily', from: '09:00', to: '17:00' }],
        skill: 'skill.fitness',
        hiring: 0.85,
        description: 'Maintain tools, materials and gear matched to the era.',
      },
    ],
    scenarios: [
      {
        id: `${packId}.start`,
        label: `${startBody.name} (${formatYear(snapshot.dropInYear, bp.calendarEraSuffix)})`,
        description: `Begin during the ${snapshot.eraLabel} with ${factions.length} active factions and ${snapshot.ruins.length} ruins on record.`,
        tags: [
          ...(isMultiBody && (bp.worldKit === 'station' || bp.worldKit === 'sci-fi' || bp.worldKit === 'otherworld') ? ['space'] : []),
          ...(bp.techTimeline !== 'standard' ? [bp.techTimeline === 'arcane-industrial' ? 'alternate-history' : bp.techTimeline] : ['historical']),
        ],
        startPlace: homePlace,
        homePlace,
        startingMoney: 220,
        ...((bp.scaleTradition && bp.scaleTradition !== 'standard') || (bp.castStyle && bp.castStyle !== 'match-art')
          ? {
              options: {
                ...(bp.scaleTradition && bp.scaleTradition !== 'standard' ? { 'core-life.worldScale': bp.scaleTradition } : {}),
                ...(bp.castStyle && bp.castStyle !== 'match-art' ? { 'core-life.castStyle': bp.castStyle } : {}),
              },
            }
          : {}),
        intro:
          `Your life begins on ${startBody.name} in ${formatYear(snapshot.dropInYear, bp.calendarEraSuffix)}, during the ${snapshot.eraLabel}. ` +
          `${snapshot.visibleEvents.at(-1)?.title ?? 'New charters are being signed'}. ` +
          (isMultiBody ? `${starSystem.bodies.length} worlds circle ${starSystem.star.name}.` : ''),
      },
    ],
  };

  return {
    packId,
    packJson,
    starSystem,
    chronicle,
    snapshot,
    summary: {
      bodies: starSystem.bodies.length,
      districts: districts.length,
      places: places.length,
      factions: factions.length,
      ruins: snapshot.ruins.length,
      loreCount: lore.length,
      ageId: snapshot.ageId,
      timelineId: bp.techTimeline,
      dropInLabel: formatYear(snapshot.dropInYear, bp.calendarEraSuffix),
      districtTraditions,
      regions: regions.length,
      settlements: settlements.length,
      routes: regionRoutes.length,
      jobRoles: jobRoles.length,
      regionPreview,
      routePreview,
    },
  };
}
