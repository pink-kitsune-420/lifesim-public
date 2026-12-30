// Shared physical occupant profile, ergonomic furniture fit tags, and moddable building scale traditions.
// Pure engine-layer data and helpers: zero RNG draws, setting-free, and strictly additive (default = 'standard').
import type { Content, Game, Id, ModApi } from '@lifesim/engine';
import { getSpeciesEntry, statureProfileFor, type SpeciesLowerBodyId } from './species-registry';

export const FURNITURE_FIT_TAGS = ['biped', 'tailed', 'winged', 'quadruped', 'serpentine', 'arachnid', 'aquatic', 'universal'] as const;
export type FurnitureFitTag = (typeof FURNITURE_FIT_TAGS)[number];

export interface OccupantProfile {
  /** Standing height from soles to crown, in metres. */
  heightM: number;
  /** Shoulder / flank clearance width, in metres. */
  widthM: number;
  /** Front-to-back body depth (long for quadrupeds / centaurs), in metres. */
  depthM: number;
  /** Comfortable seated hip height above the floor, in metres. */
  seatHeightM: number;
  /** Standing elbow height (guides counters and workbenches), in metres. */
  elbowHeightM: number;
  /** Comfortable horizontal arm reach, in metres. */
  reachM: number;
  /** Walk stride multiplier relative to a 1.70 m standard human. */
  strideScale: number;
  bodyPlan: SpeciesLowerBodyId;
  /** Ergonomic traits furniture must accommodate. */
  needs: readonly FurnitureFitTag[];
}

export interface ArchitectureMetrics {
  doorHeightM: number;
  doorWidthM: number;
  storeyHeightM: number;
  stairRiserM: number;
  stairTreadM: number;
  needsRamp: boolean;
  seatHeightM: number;
  seatDepthM: number;
  counterHeightM: number;
  tableHeightM: number;
  vehicleSeatHeightM: number;
  vehicleHeadroomM: number;
}

export interface ScaleTraditionDef {
  id: string;
  label: string;
  description?: string;
  occupant: OccupantProfile;
  /** Furniture fit tags normally stocked by venues built in this tradition. */
  acceptedFits: readonly FurnitureFitTag[];
  /** Inclusive venues stock multi-fit seating and wider clearances for visitors. */
  inclusive?: boolean;
  /** Suggested visual appearance pairing (never forces or overrides player choices). */
  visualDefault?: 'regular' | 'chibi';
  /** Optional explicit overrides for derived architecture metrics. */
  architecture?: Partial<ArchitectureMetrics>;
}

export const WORLD_SCALE_OPTION_ID = 'core-life.worldScale';
export const SCALE_TRADITIONS_FLAG = 'scaleTraditions';

export interface ScaleTraditionsState {
  districts: Record<string, string>;
  buildings: Record<string, string>;
}

const STANDARD_OCCUPANT: OccupantProfile = {
  heightM: 1.7,
  widthM: 0.5,
  depthM: 0.34,
  seatHeightM: 0.45,
  elbowHeightM: 1.04,
  reachM: 0.72,
  strideScale: 1,
  bodyPlan: 'biped',
  needs: ['biped'],
};

export const BUILTIN_SCALE_TRADITIONS: readonly ScaleTraditionDef[] = [
  {
    id: 'standard',
    label: 'Standard (~1.70 m)',
    description: 'Baseline human-proportioned buildings, doors, stairs, furniture, and vehicles.',
    occupant: STANDARD_OCCUPANT,
    acceptedFits: ['biped', 'universal'],
    visualDefault: 'regular',
    architecture: {
      doorHeightM: 2.1,
      doorWidthM: 0.9,
      storeyHeightM: 2.8,
      stairRiserM: 0.18,
      stairTreadM: 0.28,
      needsRamp: false,
      seatHeightM: 0.45,
      seatDepthM: 0.45,
      counterHeightM: 0.92,
      tableHeightM: 0.75,
      vehicleSeatHeightM: 0.44,
      vehicleHeadroomM: 1.15,
    },
  },
  {
    id: 'chibi',
    label: 'Chibi (~1.33 m)',
    description: 'Compact adult proportions with lower counters, shallower seats, shorter steps, and fitted doors.',
    occupant: {
      heightM: 1.33,
      widthM: 0.42,
      depthM: 0.32,
      seatHeightM: 0.3,
      elbowHeightM: 0.68,
      reachM: 0.56,
      strideScale: 0.78,
      bodyPlan: 'biped',
      needs: ['biped'],
    },
    acceptedFits: ['biped', 'universal'],
    visualDefault: 'chibi',
  },
  {
    id: 'tall-giant',
    label: 'Tall / Giant (~2.25 m)',
    description: 'High doorways, lofty storeys, deep seats, and raised work surfaces for very tall residents.',
    occupant: {
      heightM: 2.25,
      widthM: 0.68,
      depthM: 0.46,
      seatHeightM: 0.6,
      elbowHeightM: 1.34,
      reachM: 1.05,
      strideScale: 1.26,
      bodyPlan: 'biped',
      needs: ['biped'],
    },
    acceptedFits: ['biped', 'universal'],
    visualDefault: 'regular',
  },
  {
    id: 'centaur-open',
    label: 'Centaur / Quadruped (~2.15 m)',
    description: 'Wide doorways, ramps instead of tight stairs, open resting stalls, and backless benches.',
    occupant: {
      heightM: 2.15,
      widthM: 0.78,
      depthM: 1.45,
      seatHeightM: 0.85,
      elbowHeightM: 1.36,
      reachM: 0.85,
      strideScale: 1.22,
      bodyPlan: 'quadruped',
      needs: ['quadruped'],
    },
    acceptedFits: ['quadruped', 'tailed', 'universal', 'biped'],
    inclusive: true,
    visualDefault: 'regular',
    architecture: {
      needsRamp: true,
      doorWidthM: 1.5,
      doorHeightM: 2.65,
      storeyHeightM: 3.4,
      counterHeightM: 1.24,
      tableHeightM: 1.08,
    },
  },
  {
    id: 'avian-roost',
    label: 'Avian / Harpy Roost (~1.70 m)',
    description: 'Tall wide doorways for wingspan clearance, lofty storeys, wide perches, and backless benches.',
    occupant: {
      heightM: 1.7,
      widthM: 0.62,
      depthM: 0.44,
      seatHeightM: 0.48,
      elbowHeightM: 1.04,
      reachM: 0.74,
      strideScale: 1.02,
      bodyPlan: 'digitigrade',
      needs: ['biped', 'winged', 'tailed'],
    },
    acceptedFits: ['winged', 'tailed', 'biped', 'universal'],
    visualDefault: 'regular',
    architecture: {
      doorHeightM: 2.55,
      doorWidthM: 1.35,
      storeyHeightM: 3.35,
      needsRamp: false,
    },
  },
  {
    id: 'serpentine-den',
    label: 'Serpentine Den (~1.70 m)',
    description: 'Smooth ramps, lower seating and tables, floor coil cushions, and backless benches.',
    occupant: {
      heightM: 1.7,
      widthM: 0.56,
      depthM: 1.1,
      seatHeightM: 0.22,
      elbowHeightM: 1.0,
      reachM: 0.72,
      strideScale: 0.85,
      bodyPlan: 'serpentine',
      needs: ['serpentine', 'tailed'],
    },
    acceptedFits: ['serpentine', 'tailed', 'universal', 'biped'],
    visualDefault: 'regular',
    architecture: {
      needsRamp: true,
      doorWidthM: 1.15,
      doorHeightM: 2.15,
      storeyHeightM: 2.85,
      seatHeightM: 0.22,
      seatDepthM: 1.15,
      counterHeightM: 0.82,
      tableHeightM: 0.52,
    },
  },
  {
    id: 'aquatic-basin',
    label: 'Aquatic Basin (~1.70 m)',
    description: 'Smooth ramps, resting water basins, wide doors, and backless benches for aquatic residents.',
    occupant: {
      heightM: 1.7,
      widthM: 0.52,
      depthM: 0.5,
      seatHeightM: 0.34,
      elbowHeightM: 1.02,
      reachM: 0.72,
      strideScale: 0.92,
      bodyPlan: 'aquatic-fin',
      needs: ['aquatic'],
    },
    acceptedFits: ['aquatic', 'universal', 'biped'],
    visualDefault: 'regular',
    architecture: {
      needsRamp: true,
      doorWidthM: 1.25,
      doorHeightM: 2.2,
      storeyHeightM: 2.95,
      seatHeightM: 0.34,
      counterHeightM: 0.86,
      tableHeightM: 0.64,
    },
  },
  {
    id: 'cosmopolitan',
    label: 'Cosmopolitan (Multi-species)',
    description: 'Inclusive clearances, ramps, wide doors, and mixed seating accommodating any scale or body plan.',
    occupant: STANDARD_OCCUPANT,
    acceptedFits: [...FURNITURE_FIT_TAGS],
    inclusive: true,
    visualDefault: 'regular',
    architecture: {
      doorWidthM: 1.45,
      doorHeightM: 2.55,
      storeyHeightM: 3.2,
      needsRamp: true,
    },
  },
];

const BODY_PLANS: readonly SpeciesLowerBodyId[] = [
  'biped',
  'digitigrade',
  'quadruped',
  'serpentine',
  'arachnid',
  'aquatic-fin',
  'cecaelia-tentacles',
  'gelatinous',
];

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const round3 = (v: number) => Math.round(v * 1000) / 1000;

function bodyPlanNeed(bodyPlan: SpeciesLowerBodyId): FurnitureFitTag {
  switch (bodyPlan) {
    case 'quadruped':
      return 'quadruped';
    case 'serpentine':
      return 'serpentine';
    case 'arachnid':
      return 'arachnid';
    case 'aquatic-fin':
    case 'cecaelia-tentacles':
      return 'aquatic';
    case 'biped':
    case 'digitigrade':
    case 'gelatinous':
    default:
      return 'biped';
  }
}

/**
 * Derive an adult character's physical `OccupantProfile` from species registry defaults
 * and optional individual proportion/appendage overrides. Never draws RNG.
 */
export function occupantProfileFromSpecies(
  speciesId?: string,
  overrides?: { heightScale?: number; buildScale?: number; hasTail?: boolean; hasWings?: boolean },
): OccupantProfile {
  const entry = speciesId ? getSpeciesEntry(speciesId) : undefined;
  const bodyPlan: SpeciesLowerBodyId = entry?.recipe.bodyPlan ?? 'biped';
  const stature = entry?.stature ?? (speciesId ? statureProfileFor({ speciesModel: speciesId }) : undefined);
  const hScale = clamp((stature?.height ?? 1) * (overrides?.heightScale ?? 1), 0.55, 2.5);
  const bScale = clamp((stature?.build ?? 1) * (overrides?.buildScale ?? 1), 0.65, 2.2);

  const isQuad = bodyPlan === 'quadruped';
  const isSerp = bodyPlan === 'serpentine';
  const isArach = bodyPlan === 'arachnid';
  const isAqua = bodyPlan === 'aquatic-fin' || bodyPlan === 'cecaelia-tentacles';

  const baseHeight = isQuad ? 2.1 : isArach ? 1.8 : 1.7;
  const heightM = round3(baseHeight * hScale);
  const widthM = round3((isQuad ? 0.76 : isArach ? 1.15 : isSerp ? 0.56 : 0.5) * bScale);
  const depthM = round3((isQuad ? 1.45 : isArach ? 1.35 : isSerp ? 1.1 : 0.34) * Math.max(hScale * 0.7 + 0.3, bScale * 0.8));
  const seatHeightM = round3(isQuad ? 0.85 * hScale : isSerp ? 0.2 * hScale : isAqua ? 0.32 * hScale : 0.45 * hScale * (stature?.leg ?? 1));
  const elbowHeightM = round3(isQuad ? 1.36 * hScale : 1.04 * hScale * (0.45 + 0.55 * (stature?.torso ?? 1)));
  const reachM = round3(0.72 * hScale * (stature?.reach ?? 1));
  const strideScale = round3(clamp(hScale * (stature?.leg ?? 1) * (isQuad ? 1.05 : isSerp ? 0.85 : 1), 0.45, 2.2));

  const needs = new Set<FurnitureFitTag>([bodyPlanNeed(bodyPlan)]);
  if (overrides?.hasTail || (entry?.bodyPlan.tailChain && entry.bodyPlan.tailChain !== 'none')) needs.add('tailed');
  if (overrides?.hasWings || (entry?.bodyPlan.wingPairs ?? 0) > 0) needs.add('winged');

  return { heightM, widthM, depthM, seatHeightM, elbowHeightM, reachM, strideScale, bodyPlan, needs: [...needs] };
}

/** Derive concrete architectural & furniture dimensions from a tradition's expected occupant. */
export function architectureForTradition(tradition: ScaleTraditionDef): ArchitectureMetrics {
  const o = tradition.occupant;
  const widePlan = o.bodyPlan === 'quadruped' || o.bodyPlan === 'arachnid' || o.bodyPlan === 'serpentine';
  const base: ArchitectureMetrics = {
    doorHeightM: round3(Math.max(1.5, o.heightM * 1.24)),
    doorWidthM: round3(Math.max(0.72, o.widthM * (widePlan ? 1.85 : 1.8))),
    storeyHeightM: round3(Math.max(2.1, o.heightM * 1.65)),
    stairRiserM: round3(clamp(0.18 * (o.heightM / 1.7), 0.12, 0.26)),
    stairTreadM: round3(clamp(0.28 * (o.heightM / 1.7), 0.2, 0.4)),
    needsRamp: widePlan || !!tradition.inclusive,
    seatHeightM: round3(o.seatHeightM),
    seatDepthM: round3(clamp(o.depthM * 1.32, 0.28, 1.8)),
    counterHeightM: round3(Math.max(0.58, o.elbowHeightM - 0.12 * (o.heightM / 1.7))),
    tableHeightM: round3(Math.max(0.46, o.seatHeightM + 0.3 * (o.heightM / 1.7))),
    vehicleSeatHeightM: round3(Math.max(0.24, o.seatHeightM * 0.96)),
    vehicleHeadroomM: round3(Math.max(0.9, o.heightM * 0.68)),
  };
  return tradition.architecture ? { ...base, ...tradition.architecture } : base;
}

/** True when a piece of furniture declaring `furnitureFits` safely accommodates `occupant`. */
export function furnitureFitsOccupant(furnitureFits: readonly FurnitureFitTag[], occupant: OccupantProfile): boolean {
  if (!furnitureFits.length || furnitureFits.includes('universal')) return true;
  return occupant.needs.every((need) => furnitureFits.includes(need));
}

/**
 * Check physical doorway clearance for a visiting occupant:
 * - `'clear'`: walks through upright with comfortable headroom & shoulder margin.
 * - `'duck'`: slightly too tall (up to 1.38× door height) and width fits — stoops through.
 * - `'blocked'`: too wide or far too tall to pass physically.
 */
export function doorClearanceFor(door: { w: number; h: number }, occupant: OccupantProfile): 'clear' | 'duck' | 'blocked' {
  if (occupant.widthM > door.w * 0.96) return 'blocked';
  if (occupant.heightM > door.h * 1.38) return 'blocked';
  if (occupant.heightM > door.h * 0.98) return 'duck';
  return 'clear';
}

/** True when an occupant can safely use narrow ladders or tight steep staircases without needing a ramp or lift. */
export function canClimbNarrowAccess(occupant: OccupantProfile): boolean {
  return occupant.bodyPlan !== 'quadruped' && occupant.bodyPlan !== 'arachnid' && occupant.widthM <= 0.72;
}

function asObject(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Expected an object.');
  return raw as Record<string, unknown>;
}

function boundedNum(v: unknown, label: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
    throw Error(`${label} must be a number between ${min} and ${max}.`);
  }
  return v;
}

function fitList(raw: unknown, label: string, fallback: readonly FurnitureFitTag[]): FurnitureFitTag[] {
  if (raw === undefined) return [...fallback];
  if (!Array.isArray(raw) || raw.length === 0) throw Error(`${label} must be a non-empty list of fit tags.`);
  const out: FurnitureFitTag[] = [];
  for (const tag of raw) {
    if (typeof tag !== 'string' || !FURNITURE_FIT_TAGS.includes(tag as FurnitureFitTag)) {
      throw Error(`${label} contains unknown fit tag "${String(tag)}".`);
    }
    if (!out.includes(tag as FurnitureFitTag)) out.push(tag as FurnitureFitTag);
  }
  return out;
}

/** Strictly validate a mod or JSON data-pack `ScaleTraditionDef`. */
export function readScaleTradition(raw: unknown): ScaleTraditionDef {
  const obj = asObject(raw);
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const label = typeof obj.label === 'string' ? obj.label.trim() : '';
  if (!id || id.length > 64) throw Error('Scale tradition requires an id (1-64 characters).');
  if (!label || label.length > 48) throw Error('Scale tradition requires a label (1-48 characters).');
  const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : undefined;
  const occRaw = asObject(obj.occupant);
  const bodyPlan = (typeof occRaw.bodyPlan === 'string' ? occRaw.bodyPlan : 'biped') as SpeciesLowerBodyId;
  if (!BODY_PLANS.includes(bodyPlan)) throw Error(`Unknown bodyPlan "${String(occRaw.bodyPlan)}".`);
  const occupant: OccupantProfile = {
    heightM: boundedNum(occRaw.heightM, 'occupant.heightM', 0.5, 4.5),
    widthM: boundedNum(occRaw.widthM, 'occupant.widthM', 0.25, 2.5),
    depthM: boundedNum(occRaw.depthM, 'occupant.depthM', 0.2, 3.5),
    seatHeightM: boundedNum(occRaw.seatHeightM, 'occupant.seatHeightM', 0.12, 2.2),
    elbowHeightM: boundedNum(occRaw.elbowHeightM, 'occupant.elbowHeightM', 0.25, 3.0),
    reachM: boundedNum(occRaw.reachM, 'occupant.reachM', 0.25, 2.5),
    strideScale: boundedNum(occRaw.strideScale, 'occupant.strideScale', 0.35, 2.8),
    bodyPlan,
    needs: fitList(occRaw.needs, 'occupant.needs', [bodyPlanNeed(bodyPlan)]),
  };
  const acceptedFits = fitList(obj.acceptedFits, 'acceptedFits', [bodyPlanNeed(bodyPlan), 'universal']);
  const visualDefault = obj.visualDefault === 'regular' || obj.visualDefault === 'chibi' ? obj.visualDefault : undefined;
  if (obj.visualDefault !== undefined && !visualDefault) throw Error('visualDefault must be "regular" or "chibi".');

  let architecture: Partial<ArchitectureMetrics> | undefined;
  if (obj.architecture !== undefined) {
    const a = asObject(obj.architecture);
    const out: Partial<ArchitectureMetrics> = {};
    const numBounds: Partial<Record<keyof ArchitectureMetrics, readonly [number, number]>> = {
      doorHeightM: [1.0, 6.0],
      doorWidthM: [0.5, 4.0],
      storeyHeightM: [1.6, 8.0],
      stairRiserM: [0.08, 0.4],
      stairTreadM: [0.15, 0.8],
      seatHeightM: [0.12, 2.2],
      seatDepthM: [0.2, 2.5],
      counterHeightM: [0.4, 2.5],
      tableHeightM: [0.35, 2.2],
      vehicleSeatHeightM: [0.15, 1.8],
      vehicleHeadroomM: [0.6, 3.5],
    };
    for (const [k, v] of Object.entries(a)) {
      if (k === 'needsRamp') {
        if (typeof v !== 'boolean') throw Error('architecture.needsRamp must be a boolean.');
        out.needsRamp = v;
      } else if (Object.hasOwn(numBounds, k)) {
        const [min, max] = numBounds[k as keyof ArchitectureMetrics]!;
        (out as Record<string, number>)[k] = boundedNum(v, `architecture.${k}`, min, max);
      } else {
        throw Error(`Unknown architecture field "${k}".`);
      }
    }
    architecture = out;
  }

  return {
    id,
    label,
    ...(description ? { description } : {}),
    occupant,
    acceptedFits,
    ...(typeof obj.inclusive === 'boolean' ? { inclusive: obj.inclusive } : {}),
    ...(visualDefault ? { visualDefault } : {}),
    ...(architecture ? { architecture } : {}),
  };
}

function stateOf(world: Game['world']): ScaleTraditionsState {
  const raw = world.flags[SCALE_TRADITIONS_FLAG];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const r = raw as Partial<ScaleTraditionsState>;
    return {
      districts: r.districts && typeof r.districts === 'object' ? r.districts : {},
      buildings: r.buildings && typeof r.buildings === 'object' ? r.buildings : {},
    };
  }
  return { districts: {}, buildings: {} };
}

export function registerScaleTraditions(api: ModApi): void {
  const reg = api.defineRegistry<ScaleTraditionDef>('scale-traditions');
  for (const t of BUILTIN_SCALE_TRADITIONS) reg.add(t);

  api.worldOption({
    id: WORLD_SCALE_OPTION_ID,
    label: 'World scale & architecture',
    type: 'select',
    default: 'standard',
    description: 'Controls the default physical scale for newly generated districts, doors, furniture, and vehicles. Existing saves stay Standard.',
    options: [
      { value: 'standard', label: 'Standard (~1.70 m)' },
      { value: 'chibi', label: 'Chibi (~1.33 m)' },
      { value: 'species-driven', label: 'Species-driven (from residents)' },
      { value: 'cosmopolitan', label: 'Cosmopolitan (Multi-species)' },
      { value: 'tall-giant', label: 'Tall / Giant (~2.25 m)' },
      { value: 'centaur-open', label: 'Centaur / Quadruped' },
      { value: 'avian-roost', label: 'Avian / Harpy Roost' },
      { value: 'serpentine-den', label: 'Serpentine Den' },
      { value: 'aquatic-basin', label: 'Aquatic Basin' },
    ],
  });

  api.event<{ districtId: Id; traditionId: Id | null }>({
    id: 'world.district-tradition',
    reduce(world, d) {
      const cur = stateOf(world);
      const districts = { ...cur.districts };
      if (d.traditionId === null) delete districts[d.districtId];
      else districts[d.districtId] = d.traditionId;
      world.flags[SCALE_TRADITIONS_FLAG] = { districts, buildings: { ...cur.buildings } };
    },
  });

  api.event<{ placeId: Id; traditionId: Id | null }>({
    id: 'world.building-tradition',
    reduce(world, d) {
      const cur = stateOf(world);
      const buildings = { ...cur.buildings };
      if (d.traditionId === null) delete buildings[d.placeId];
      else buildings[d.placeId] = d.traditionId;
      world.flags[SCALE_TRADITIONS_FLAG] = { districts: { ...cur.districts }, buildings };
    },
  });

  api.event<{ who: Id; scaleTradition?: string | null; heightScale?: number | null; buildScale?: number | null }>({
    id: 'character.stature.set',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (!c) return;
      if (d.scaleTradition !== undefined) {
        if (d.scaleTradition === null || !d.scaleTradition.trim()) delete c.flags.scaleTradition;
        else c.flags.scaleTradition = d.scaleTradition.trim();
      }
      if (d.heightScale !== undefined) {
        if (d.heightScale === null || !Number.isFinite(d.heightScale) || Math.abs(d.heightScale - 1) < 0.005) {
          delete c.flags.heightScale;
        } else {
          c.flags.heightScale = round3(clamp(d.heightScale, 0.55, 2.5));
        }
      }
      if (d.buildScale !== undefined) {
        if (d.buildScale === null || !Number.isFinite(d.buildScale) || Math.abs(d.buildScale - 1) < 0.005) {
          delete c.flags.buildScale;
        } else {
          c.flags.buildScale = round3(clamp(d.buildScale, 0.65, 2.2));
        }
      }
    },
  });
}

export function scaleTraditionsOf(content: Content | null | undefined): readonly ScaleTraditionDef[] {
  return content?.customRegistry<ScaleTraditionDef>('scale-traditions')?.all() ?? BUILTIN_SCALE_TRADITIONS;
}

export function scaleTraditionFromList(traditions: readonly ScaleTraditionDef[], id: string | undefined): ScaleTraditionDef {
  if (!id) return traditions[0] ?? BUILTIN_SCALE_TRADITIONS[0]!;
  return traditions.find((t) => t.id === id) ?? BUILTIN_SCALE_TRADITIONS[0]!;
}

export function scaleTraditionById(content: Content | null | undefined, id: string | undefined): ScaleTraditionDef {
  return scaleTraditionFromList(scaleTraditionsOf(content), id);
}

export function isStandardTradition(tradition: ScaleTraditionDef | null | undefined): boolean {
  return !tradition || tradition.id === 'standard';
}

export function worldScaleModeFromWorld(world: Game['world'] | null | undefined): string {
  const v = world?.options?.[WORLD_SCALE_OPTION_ID];
  return typeof v === 'string' && v ? v : 'standard';
}

export function worldScaleModeOf(game: Game | null | undefined): string {
  if (!game) return 'standard';
  const v = game.option(WORLD_SCALE_OPTION_ID);
  return typeof v === 'string' && v ? v : 'standard';
}

function speciesModelOf(ch: Game['world']['characters'][string] | undefined): string | undefined {
  if (!ch) return undefined;
  if (typeof ch.flags.speciesModel === 'string' && ch.flags.speciesModel) return ch.flags.speciesModel;
  const vl = ch.flags.visualLook;
  if (vl && typeof vl === 'object' && !Array.isArray(vl)) {
    const sp = (vl as { speciesModel?: unknown }).speciesModel;
    if (typeof sp === 'string' && sp) return sp;
  }
  return undefined;
}

/**
 * Pure deterministic mapping from a species id to its matching architecture tradition id.
 * Never draws RNG; falls back to `'standard'` if the species is unknown or the tradition is absent from `traditions`.
 */
export function traditionIdForSpecies(
  speciesId: string | undefined | null,
  traditions: readonly ScaleTraditionDef[] = BUILTIN_SCALE_TRADITIONS,
): string {
  const entry = speciesId ? getSpeciesEntry(speciesId) : undefined;
  if (!entry) return 'standard';
  const pickIf = (id: string) => (traditions.some((t) => t.id === id) ? id : 'standard');
  const bp = entry.recipe.bodyPlan;
  if (bp === 'quadruped' || bp === 'arachnid') return pickIf('centaur-open');
  if (bp === 'serpentine') return pickIf('serpentine-den');
  if (bp === 'aquatic-fin' || bp === 'cecaelia-tentacles' || entry.capabilities.aquaticRespiration) return pickIf('aquatic-basin');
  if (entry.bodyPlan.wingPairs > 0) return pickIf('avian-roost');
  const h = entry.stature?.height ?? 1;
  const leg = entry.stature?.leg ?? 1;
  if (h <= 0.88 || (h <= 0.92 && leg <= 0.9)) return pickIf('chibi');
  if (h >= 1.1) return pickIf('tall-giant');
  return 'standard';
}

function deriveSpeciesTraditionIdForWorld(
  world: Game['world'],
  districtId: Id,
  traditions: readonly ScaleTraditionDef[] = BUILTIN_SCALE_TRADITIONS,
): string {
  const counts = new Map<string, number>();
  const tally = (speciesModel: string | undefined) => {
    if (!speciesModel || !getSpeciesEntry(speciesModel)) return;
    const tid = traditionIdForSpecies(speciesModel, traditions);
    counts.set(tid, (counts.get(tid) ?? 0) + 1);
  };
  for (const ch of Object.values(world.characters)) {
    const home = ch.homeId ? world.places[ch.homeId] : undefined;
    if (home?.district !== districtId) continue;
    tally(speciesModelOf(ch));
  }
  if (!counts.size) {
    tally(speciesModelOf(world.characters[world.playerId]));
  }
  if (counts.size > 1) return traditions.some((t) => t.id === 'cosmopolitan') ? 'cosmopolitan' : 'standard';
  return counts.keys().next().value ?? 'standard';
}

/** Resolve a district's founding scale tradition from raw `World` state (zero RNG draws). */
export function resolveDistrictTraditionForWorld(
  world: Game['world'],
  districtId: Id,
  traditions: readonly ScaleTraditionDef[] = BUILTIN_SCALE_TRADITIONS,
): ScaleTraditionDef {
  const override = stateOf(world).districts[districtId];
  if (override) return scaleTraditionFromList(traditions, override);
  const mode = worldScaleModeFromWorld(world);
  if (mode === 'species-driven') return scaleTraditionFromList(traditions, deriveSpeciesTraditionIdForWorld(world, districtId, traditions));
  return scaleTraditionFromList(traditions, mode);
}

/** Resolve a building's frozen scale tradition from raw `World` state (zero RNG draws). */
export function resolveBuildingTraditionForWorld(
  world: Game['world'],
  placeId: Id,
  districtId?: Id,
  traditions: readonly ScaleTraditionDef[] = BUILTIN_SCALE_TRADITIONS,
): ScaleTraditionDef {
  const state = stateOf(world);
  const own = state.buildings[placeId];
  if (own) return scaleTraditionFromList(traditions, own);
  const dId = districtId ?? world.places[placeId]?.district;
  if (dId) return resolveDistrictTraditionForWorld(world, dId, traditions);
  const mode = worldScaleModeFromWorld(world);
  return scaleTraditionFromList(traditions, mode === 'species-driven' ? 'standard' : mode);
}

/** Resolve a district's founding scale tradition: explicit override → worldScale option → species-driven → 'standard'. */
export function resolveDistrictTradition(game: Game, districtId: Id): ScaleTraditionDef {
  return resolveDistrictTraditionForWorld(game.world, districtId, scaleTraditionsOf(game.content));
}

/** Resolve a building's frozen scale tradition: building override → district tradition → worldScale → 'standard'. */
export function resolveBuildingTradition(game: Game, placeId: Id, districtId?: Id): ScaleTraditionDef {
  return resolveBuildingTraditionForWorld(game.world, placeId, districtId, scaleTraditionsOf(game.content));
}

function scaleOccupantProfile(base: OccupantProfile, heightScale?: number, buildScale?: number): OccupantProfile {
  const hs = typeof heightScale === 'number' && Number.isFinite(heightScale) ? clamp(heightScale, 0.55, 2.5) : 1;
  const bs = typeof buildScale === 'number' && Number.isFinite(buildScale) ? clamp(buildScale, 0.65, 2.2) : 1;
  if (hs === 1 && bs === 1) return base;
  return {
    ...base,
    heightM: round3(base.heightM * hs),
    widthM: round3(base.widthM * bs),
    depthM: round3(base.depthM * Math.max(hs * 0.7 + 0.3, bs * 0.8)),
    seatHeightM: round3(base.seatHeightM * hs),
    elbowHeightM: round3(base.elbowHeightM * hs),
    reachM: round3(base.reachM * hs),
    strideScale: round3(clamp(base.strideScale * hs, 0.35, 2.8)),
  };
}

function pctOverrideScale(raw: unknown, min: number, max: number): number | undefined {
  if (typeof raw !== 'string' && typeof raw !== 'number') return undefined;
  const trimmed = typeof raw === 'string' ? raw.trim() : String(raw);
  if (!trimmed || trimmed === '100') return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || Math.abs(n - 100) < 0.5) return undefined;
  return round3(clamp(n / 100, min, max));
}

function applyVisualBodyPlanOverrides(base: OccupantProfile, vl: Record<string, unknown> | null): OccupantProfile {
  if (!vl) return base;
  let nextPlan = base.bodyPlan;
  let changedPlan = false;
  if (typeof vl.lowerBody === 'string' && vl.lowerBody !== 'auto' && BODY_PLANS.includes(vl.lowerBody as SpeciesLowerBodyId)) {
    const chosen = vl.lowerBody as SpeciesLowerBodyId;
    if (chosen !== base.bodyPlan) {
      nextPlan = chosen;
      changedPlan = true;
    }
  }
  const hasWingOverride = vl.wingPairs === '1' || vl.wingPairs === '2' || vl.wingPairs === 1 || vl.wingPairs === 2;
  const hasTailOverride = typeof vl.tailStyle === 'string' && vl.tailStyle !== '' && vl.tailStyle !== 'auto' && vl.tailStyle !== 'none';
  if (!changedPlan && !hasWingOverride && !hasTailOverride) return base;

  const needs = new Set<FurnitureFitTag>(base.needs);
  if (changedPlan) needs.add(bodyPlanNeed(nextPlan));
  if (hasWingOverride) needs.add('winged');
  if (hasTailOverride) needs.add('tailed');

  let widthM = base.widthM;
  let depthM = base.depthM;
  let seatHeightM = base.seatHeightM;
  if (changedPlan) {
    if (nextPlan === 'quadruped') {
      widthM = Math.max(widthM, 0.76);
      depthM = Math.max(depthM, 1.45);
      seatHeightM = Math.max(seatHeightM, 0.85);
    } else if (nextPlan === 'arachnid') {
      widthM = Math.max(widthM, 1.15);
      depthM = Math.max(depthM, 1.35);
    } else if (nextPlan === 'serpentine') {
      widthM = Math.max(widthM, 0.56);
      depthM = Math.max(depthM, 1.1);
      seatHeightM = Math.min(seatHeightM, 0.22);
    } else if (nextPlan === 'aquatic-fin' || nextPlan === 'cecaelia-tentacles') {
      seatHeightM = Math.min(seatHeightM, 0.34);
    }
  }

  return {
    ...base,
    bodyPlan: nextPlan,
    widthM,
    depthM,
    seatHeightM,
    needs: [...needs],
  };
}

export interface CharacterStatureOverride {
  scaleTradition?: string;
  heightScale?: number;
  buildScale?: number;
}

export function characterStatureOf(game: Game | null | undefined, who: Id): CharacterStatureOverride {
  const ch = game?.world.characters[who];
  if (!ch) return {};
  const out: CharacterStatureOverride = {};
  if (typeof ch.flags.scaleTradition === 'string' && ch.flags.scaleTradition.trim()) {
    out.scaleTradition = ch.flags.scaleTradition.trim();
  }
  if (typeof ch.flags.heightScale === 'number' && Number.isFinite(ch.flags.heightScale) && Math.abs(ch.flags.heightScale - 1) >= 0.005) {
    out.heightScale = round3(clamp(ch.flags.heightScale, 0.55, 2.5));
  }
  if (typeof ch.flags.buildScale === 'number' && Number.isFinite(ch.flags.buildScale) && Math.abs(ch.flags.buildScale - 1) >= 0.005) {
    out.buildScale = round3(clamp(ch.flags.buildScale, 0.65, 2.2));
  }
  return out;
}

export function setCharacterStature(
  game: Game,
  who: Id,
  patch: { scaleTradition?: string | null; heightScale?: number | null; buildScale?: number | null },
): void {
  if (!Object.hasOwn(game.world.characters, who)) throw Error('Choose an existing character.');
  if (patch.scaleTradition !== undefined && patch.scaleTradition !== null && patch.scaleTradition.trim() !== '') {
    const id = patch.scaleTradition.trim();
    if (!scaleTraditionsOf(game.content).some((t) => t.id === id)) {
      throw Error(`Unknown scale tradition "${id}".`);
    }
  }
  game.emit('character.stature.set', {
    who,
    ...(patch.scaleTradition !== undefined ? { scaleTradition: patch.scaleTradition } : {}),
    ...(patch.heightScale !== undefined ? { heightScale: patch.heightScale } : {}),
    ...(patch.buildScale !== undefined ? { buildScale: patch.buildScale } : {}),
  });
}

/**
 * Derive an adult character's physical `OccupantProfile` (kept constant as they travel).
 * Non-human species keep their species body plan & stature. Human characters carry any explicit
 * `flags.scaleTradition`, else inherit their home/world founding scale tradition when non-standard.
 */
export function occupantProfileForCharacter(game: Game | null | undefined, characterId?: Id): OccupantProfile {
  if (!game) return STANDARD_OCCUPANT;
  const ch = characterId ? game.world.characters[characterId] : game.player;
  if (!ch) return STANDARD_OCCUPANT;
  const vl =
    ch.flags.visualLook && typeof ch.flags.visualLook === 'object' && !Array.isArray(ch.flags.visualLook)
      ? (ch.flags.visualLook as Record<string, unknown>)
      : null;
  const speciesModel = speciesModelOf(ch);
  const explicitHeight = typeof ch.flags.heightScale === 'number' ? ch.flags.heightScale : undefined;
  const explicitBuild = typeof ch.flags.buildScale === 'number' ? ch.flags.buildScale : undefined;
  const heightScale = explicitHeight ?? pctOverrideScale(vl?.heightPct, 0.82, 1.18);
  const buildScale = explicitBuild ?? pctOverrideScale(vl?.buildPct, 0.75, 1.35);
  const isHuman = !speciesModel || speciesModel === 'human';

  if (isHuman) {
    const explicitTrad = typeof ch.flags.scaleTradition === 'string' ? ch.flags.scaleTradition : undefined;
    let base: OccupantProfile;
    if (explicitTrad) {
      const t = scaleTraditionById(game.content, explicitTrad);
      base = scaleOccupantProfile(t.occupant, heightScale, buildScale);
    } else {
      const homeTrad = ch.homeId ? resolveBuildingTradition(game, ch.homeId) : scaleTraditionById(game.content, worldScaleModeOf(game));
      base = !isStandardTradition(homeTrad)
        ? scaleOccupantProfile(homeTrad.occupant, heightScale, buildScale)
        : scaleOccupantProfile(STANDARD_OCCUPANT, heightScale, buildScale);
    }
    return applyVisualBodyPlanOverrides(base, vl);
  }

  const base = occupantProfileFromSpecies(speciesModel, {
    ...(heightScale !== undefined ? { heightScale } : {}),
    ...(buildScale !== undefined ? { buildScale } : {}),
  });
  return applyVisualBodyPlanOverrides(base, vl);
}

export function setDistrictTradition(game: Game, districtId: Id, traditionId: Id | null): void {
  if (traditionId !== null && !scaleTraditionsOf(game.content).some((t) => t.id === traditionId)) {
    throw Error(`Unknown scale tradition "${traditionId}".`);
  }
  game.emit('world.district-tradition', { districtId, traditionId });
}

export function setBuildingTradition(game: Game, placeId: Id, traditionId: Id | null): void {
  if (traditionId !== null && !scaleTraditionsOf(game.content).some((t) => t.id === traditionId)) {
    throw Error(`Unknown scale tradition "${traditionId}".`);
  }
  game.emit('world.building-tradition', { placeId, traditionId });
}
