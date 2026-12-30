// Unified WorldVerb action & activity contract (`'world-verbs'`).
// Bridges CANONICAL_ACTION_CATEGORIES, [E] street/room interactable kinds, and `living-acts`
// across 2D Side, 2.5D, 3D, Text, and VN under three play modes: `hands-on | queued | managed`.
// Pure metadata derivation — NEVER mutates `game.rng` or legacy registries.

import type { Game, Id, ModApi } from '@lifesim/engine';
import { BUILTIN_LIVING_ACTS, type LivingActDef } from './living';
import { CANONICAL_ACTION_CATEGORIES, type ActionCategoryDef } from './navigation';
import { resolveWorldProfile, type WorldEraFamily } from './world-profile';

export const WORLD_VERBS_REGISTRY = 'world-verbs';
export const WORLD_VERB_PLAY_MODES = ['hands-on', 'queued', 'managed'] as const;

export type WorldVerbPlayMode = (typeof WORLD_VERB_PLAY_MODES)[number];
export type WorldVerbSource = 'registry' | 'category' | 'interactable' | 'living-act';

export interface WorldVerbDef {
  id: Id;
  label: string;
  category: string;
  modes: WorldVerbPlayMode[];
  targetKinds: string[];
  requiredTools?: string[];
  requiredSkills?: string[];
  minutes?: number;
  interruptible?: boolean;
  eraTags?: string[];
  actionId?: Id;
  livingActId?: Id;
  source?: WorldVerbSource;
}

export interface WorldVerbQueryOpts {
  mode?: WorldVerbPlayMode;
  playMode?: WorldVerbPlayMode;
  category?: string;
  era?: WorldEraFamily | 'all' | (string & {});
  includeShims?: boolean;
}

/** Canonical list of `[E]` interactable kinds shared across street & room views. */
export const WORLD_INTERACTABLE_KINDS = [
  'door',
  'way',
  'held',
  'hatch',
  'station',
  'person',
  'vehicle',
  'item',
  'seat',
  'surface',
  'animal',
  'spar',
  'foe',
  'teach',
  'water',
  'bed',
  'fish',
  'sunken',
  'landmark',
  'civic',
  'hazard',
  'industry',
  'workshop',
  'sanitation',
  'gathering',
  'business',
  'justice',
  'ceremony',
  'barn',
  'caravan',
  'rail',
  'external',
  'door-toggle',
  'isru',
  'hydro',
  'deck',
  'drone',
  'tree',
  'plant',
  'plot',
  'lamp',
  'house',
  'ladder',
  'pole',
  'gas-valve',
  'manhole',
  'plumbing',
  'land',
  'well',
  'adrift',
  'shove',
] as const;

export type WorldInteractableKind = (typeof WORLD_INTERACTABLE_KINDS)[number];

const CATEGORY_META: Record<
  string,
  { modes: WorldVerbPlayMode[]; targetKinds: string[]; actionId?: Id; eraTags?: string[]; minutes?: number; interruptible?: boolean }
> = {
  Work: { modes: ['hands-on', 'queued', 'managed'], targetKinds: ['place', 'business', 'workshop', 'industry', 'station'], minutes: 60 },
  Learning: { modes: ['hands-on', 'queued', 'managed'], targetKinds: ['place', 'person', 'teach', 'surface'], minutes: 60 },
  Order: { modes: ['hands-on', 'queued'], targetKinds: ['place', 'person', 'surface'], actionId: 'core-life.buy', minutes: 15 },
  Shop: { modes: ['hands-on', 'queued', 'managed'], targetKinds: ['place', 'business', 'caravan', 'item'], actionId: 'core-life.buy', minutes: 10 },
  Needs: { modes: ['hands-on', 'queued'], targetKinds: ['bed', 'seat', 'surface', 'item', 'water'], minutes: 30, interruptible: true },
  Health: { modes: ['hands-on', 'queued'], targetKinds: ['place', 'person', 'item'], minutes: 20 },
  Fitness: { modes: ['hands-on', 'queued'], targetKinds: ['place', 'station', 'spar'], actionId: 'core-life.workout', minutes: 60 },
  Clothes: { modes: ['hands-on', 'queued'], targetKinds: ['item', 'surface', 'person'], minutes: 10 },
  Grooming: { modes: ['hands-on', 'queued'], targetKinds: ['surface', 'place'], minutes: 15 },
  'Clinic & Salon': { modes: ['hands-on', 'queued'], targetKinds: ['place', 'person'], minutes: 30 },
  Leisure: { modes: ['hands-on', 'queued'], targetKinds: ['seat', 'surface', 'place', 'tv'], minutes: 45, interruptible: true },
  Games: { modes: ['hands-on', 'queued'], targetKinds: ['station', 'person'], minutes: 30, interruptible: true },
  Skills: {
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['surface', 'workshop', 'station', 'place'],
    actionId: 'core-life.study',
    minutes: 60,
  },
  Home: { modes: ['hands-on', 'queued', 'managed'], targetKinds: ['house', 'surface', 'plot', 'lamp'], minutes: 20, interruptible: true },
  Items: { modes: ['hands-on', 'queued'], targetKinds: ['item', 'held', 'surface', 'vehicle'], minutes: 5 },
  Bank: { modes: ['hands-on', 'queued'], targetKinds: ['place', 'civic', 'business'], minutes: 10 },
  Goals: { modes: ['hands-on', 'queued', 'managed'], targetKinds: ['place', 'person', 'landmark'], minutes: 5 },
  Phone: { modes: ['hands-on', 'queued'], targetKinds: ['item', 'person'], eraTags: ['modern', 'scifi'], minutes: 5 },
  Time: { modes: ['hands-on', 'queued'], targetKinds: ['place', 'seat', 'bed'], minutes: 30, interruptible: true },
};

const INTERACTABLE_META: Record<
  WorldInteractableKind,
  {
    label: string;
    category: string;
    modes: WorldVerbPlayMode[];
    minutes: number;
    interruptible: boolean;
    eraTags?: string[];
    requiredTools?: string[];
  }
> = {
  door: { label: 'Use door', category: 'Home', modes: ['hands-on'], minutes: 1, interruptible: true },
  way: { label: 'Follow path', category: 'Leisure', modes: ['hands-on'], minutes: 5, interruptible: true },
  held: { label: 'Use held item', category: 'Items', modes: ['hands-on'], minutes: 5, interruptible: true },
  hatch: { label: 'Open hatch', category: 'Home', modes: ['hands-on'], minutes: 1, interruptible: true },
  station: { label: 'Use station', category: 'Games', modes: ['hands-on', 'queued'], minutes: 20, interruptible: true },
  person: { label: 'Talk to person', category: 'Leisure', modes: ['hands-on', 'queued'], minutes: 15, interruptible: true },
  vehicle: { label: 'Operate vehicle', category: 'Work', modes: ['hands-on', 'queued', 'managed'], minutes: 15, interruptible: true },
  item: { label: 'Pick up item', category: 'Items', modes: ['hands-on', 'queued'], minutes: 2, interruptible: true },
  seat: { label: 'Sit down', category: 'Needs', modes: ['hands-on', 'queued'], minutes: 10, interruptible: true },
  surface: { label: 'Use surface', category: 'Home', modes: ['hands-on', 'queued'], minutes: 10, interruptible: true },
  animal: { label: 'Tend animal', category: 'Work', modes: ['hands-on', 'queued', 'managed'], minutes: 15, interruptible: true },
  spar: { label: 'Spar', category: 'Fitness', modes: ['hands-on', 'queued'], minutes: 30, interruptible: false },
  foe: { label: 'Engage foe', category: 'Fitness', modes: ['hands-on'], minutes: 15, interruptible: false },
  teach: { label: 'Learn or teach', category: 'Learning', modes: ['hands-on', 'queued', 'managed'], minutes: 45, interruptible: true },
  water: { label: 'Draw or use water', category: 'Needs', modes: ['hands-on', 'queued', 'managed'], minutes: 10, interruptible: true },
  bed: { label: 'Sleep or rest', category: 'Needs', modes: ['hands-on', 'queued'], minutes: 60, interruptible: true },
  fish: { label: 'Fish', category: 'Leisure', modes: ['hands-on', 'queued', 'managed'], minutes: 30, interruptible: true },
  sunken: { label: 'Search sunken site', category: 'Items', modes: ['hands-on', 'queued'], minutes: 20, interruptible: true },
  landmark: { label: 'Explore landmark', category: 'Leisure', modes: ['hands-on', 'queued'], minutes: 20, interruptible: true },
  civic: { label: 'Civic business', category: 'Work', modes: ['hands-on', 'queued', 'managed'], minutes: 20, interruptible: true },
  hazard: { label: 'Handle hazard', category: 'Home', modes: ['hands-on', 'managed'], minutes: 15, interruptible: false },
  industry: { label: 'Work industry site', category: 'Work', modes: ['hands-on', 'queued', 'managed'], minutes: 60, interruptible: true },
  workshop: { label: 'Craft at workshop', category: 'Skills', modes: ['hands-on', 'queued', 'managed'], minutes: 45, interruptible: true },
  sanitation: { label: 'Maintain sanitation', category: 'Home', modes: ['hands-on', 'queued', 'managed'], minutes: 20, interruptible: true },
  gathering: { label: 'Join gathering', category: 'Leisure', modes: ['hands-on', 'queued'], minutes: 30, interruptible: true },
  business: { label: 'Manage business', category: 'Work', modes: ['hands-on', 'queued', 'managed'], minutes: 30, interruptible: true },
  justice: { label: 'Attend legal matter', category: 'Work', modes: ['hands-on', 'queued'], minutes: 30, interruptible: false },
  ceremony: { label: 'Attend ceremony', category: 'Leisure', modes: ['hands-on', 'queued'], minutes: 60, interruptible: false },
  barn: { label: 'Tend barn', category: 'Work', modes: ['hands-on', 'queued', 'managed'], minutes: 30, interruptible: true },
  caravan: { label: 'Trade with caravan', category: 'Shop', modes: ['hands-on', 'queued', 'managed'], minutes: 20, interruptible: true },
  rail: {
    label: 'Use rail stop',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    minutes: 15,
    interruptible: true,
    eraTags: ['industrial', 'modern', 'scifi'],
  },
  external: { label: 'Use world fixture', category: 'Leisure', modes: ['hands-on'], minutes: 10, interruptible: true },
  'door-toggle': { label: 'Open or shut door', category: 'Home', modes: ['hands-on'], minutes: 1, interruptible: true },
  isru: {
    label: 'Operate ISRU extractor',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    minutes: 45,
    interruptible: true,
    eraTags: ['scifi'],
  },
  hydro: {
    label: 'Harvest hydroponics',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    minutes: 30,
    interruptible: true,
    eraTags: ['scifi'],
  },
  deck: { label: 'Walk vehicle deck', category: 'Work', modes: ['hands-on'], minutes: 5, interruptible: true },
  drone: {
    label: 'Command drone',
    category: 'Skills',
    modes: ['hands-on', 'queued', 'managed'],
    minutes: 15,
    interruptible: true,
    eraTags: ['scifi'],
  },
  tree: { label: 'Harvest or climb tree', category: 'Work', modes: ['hands-on', 'queued', 'managed'], minutes: 30, interruptible: true },
  plant: { label: 'Forage plant', category: 'Needs', modes: ['hands-on', 'queued', 'managed'], minutes: 10, interruptible: true },
  plot: { label: 'Work garden plot', category: 'Home', modes: ['hands-on', 'queued', 'managed'], minutes: 25, interruptible: true },
  lamp: { label: 'Tend lamp', category: 'Home', modes: ['hands-on', 'queued', 'managed'], minutes: 5, interruptible: true },
  house: { label: 'Build or enter house', category: 'Home', modes: ['hands-on', 'queued', 'managed'], minutes: 30, interruptible: true },
  ladder: { label: 'Climb ladder', category: 'Home', modes: ['hands-on'], minutes: 2, interruptible: true },
  pole: {
    label: 'Service utility pole',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    minutes: 25,
    interruptible: false,
    eraTags: ['industrial', 'modern', 'scifi'],
  },
  'gas-valve': {
    label: 'Operate gas valve',
    category: 'Home',
    modes: ['hands-on', 'managed'],
    minutes: 5,
    interruptible: false,
    eraTags: ['industrial', 'modern', 'scifi'],
  },
  manhole: { label: 'Inspect manhole', category: 'Home', modes: ['hands-on', 'queued', 'managed'], minutes: 20, interruptible: true },
  plumbing: { label: 'Service plumbing', category: 'Home', modes: ['hands-on', 'queued', 'managed'], minutes: 25, interruptible: true },
  land: { label: 'Inspect plot of land', category: 'Home', modes: ['hands-on', 'queued', 'managed'], minutes: 10, interruptible: true },
  well: {
    label: 'Draw from well',
    category: 'Needs',
    modes: ['hands-on', 'queued', 'managed'],
    minutes: 10,
    interruptible: true,
    eraTags: ['medieval', 'industrial', 'arcane'],
  },
  adrift: { label: 'Recover adrift object', category: 'Work', modes: ['hands-on', 'queued'], minutes: 15, interruptible: true, eraTags: ['scifi'] },
  shove: { label: 'Push or pull', category: 'Home', modes: ['hands-on'], minutes: 5, interruptible: true },
};

const LIVING_ACT_CATEGORY: Record<string, string> = {
  cook: 'Needs',
  eat: 'Needs',
  dishes: 'Home',
  groom: 'Grooming',
  drink: 'Order',
  read: 'Skills',
  exercise: 'Fitness',
  stretch: 'Fitness',
  browse: 'Shop',
  laundry: 'Clothes',
  relax: 'Leisure',
  'hang-out': 'Leisure',
  work: 'Work',
  sleep: 'Needs',
};

function slugifyCategory(id: string): string {
  return id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Derive baseline `WorldVerbDef` shims from `CANONICAL_ACTION_CATEGORIES`. */
export function deriveCategoryVerbs(categories: readonly ActionCategoryDef[] = CANONICAL_ACTION_CATEGORIES): WorldVerbDef[] {
  return categories.map((cat) => {
    const meta = CATEGORY_META[cat.id];
    const label = cat.label ?? cat.id;
    return {
      id: `cat.${slugifyCategory(cat.id)}`,
      label,
      category: cat.id,
      modes: meta ? [...meta.modes] : ['hands-on', 'queued'],
      targetKinds: meta ? [...meta.targetKinds] : ['place'],
      ...(meta?.actionId ? { actionId: meta.actionId } : {}),
      ...(meta?.eraTags ? { eraTags: [...meta.eraTags] } : {}),
      ...(meta?.minutes !== undefined ? { minutes: meta.minutes } : {}),
      interruptible: meta?.interruptible ?? true,
      source: 'category',
    };
  });
}

/** Derive baseline `WorldVerbDef` shims from all `[E]` interactable kinds. */
export function deriveInteractableVerbs(): WorldVerbDef[] {
  return WORLD_INTERACTABLE_KINDS.map((kind) => {
    const meta = INTERACTABLE_META[kind];
    return {
      id: `interact.${kind}`,
      label: meta.label,
      category: meta.category,
      modes: [...meta.modes],
      targetKinds: [kind],
      minutes: meta.minutes,
      interruptible: meta.interruptible,
      ...(meta.eraTags ? { eraTags: [...meta.eraTags] } : {}),
      ...(meta.requiredTools ? { requiredTools: [...meta.requiredTools] } : {}),
      source: 'interactable',
    };
  });
}

/** Derive baseline `WorldVerbDef` shims from built-in and mod-registered `living-acts`. */
export function deriveLivingActVerbs(game: Game): WorldVerbDef[] {
  const custom = game.content.customRegistry<LivingActDef>('living-acts')?.all() ?? [];
  const byId = new Map<Id, LivingActDef>();
  for (const act of BUILTIN_LIVING_ACTS) byId.set(act.id, act);
  for (const act of custom) byId.set(act.id, act);

  return [...byId.values()]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((act) => {
      const category = LIVING_ACT_CATEGORY[act.id] ?? 'Leisure';
      const modes: WorldVerbPlayMode[] = act.id === 'work' ? ['hands-on', 'queued', 'managed'] : ['hands-on', 'queued', 'managed'];
      const targetKinds = [...new Set(['room', 'spot', ...act.tags])];
      const label = act.label ? act.label.charAt(0).toUpperCase() + act.label.slice(1) : act.id;
      return {
        id: `living.${act.id}`,
        label,
        category,
        modes,
        targetKinds,
        interruptible: true,
        livingActId: act.id,
        source: 'living-act',
      };
    });
}

const SOURCE_ORDER: Record<WorldVerbSource, number> = {
  registry: 0,
  interactable: 1,
  category: 2,
  'living-act': 3,
};

/**
 * Resolve all available `WorldVerbDef` entries for a game, optionally filtered by `targetKind`,
 * play mode (`hands-on | queued | managed`), category, and era tag.
 * Explicit `'world-verbs'` registry entries override derived shims with the same `id`.
 */
export function worldVerbsFor(game: Game, targetKind?: string | null, opts?: WorldVerbPlayMode | WorldVerbQueryOpts): WorldVerbDef[] {
  const query: WorldVerbQueryOpts = typeof opts === 'string' ? { mode: opts } : (opts ?? {});
  const wantedMode = query.mode ?? query.playMode;
  const wantedTarget = targetKind && targetKind !== '*' && targetKind !== 'all' ? targetKind : null;
  const wantedCategory = query.category ? query.category.toLowerCase() : null;
  const era = query.era === 'all' ? null : (query.era ?? resolveWorldProfile(game).eraFamily);

  const byId = new Map<Id, WorldVerbDef>();
  if (query.includeShims !== false) {
    for (const v of deriveCategoryVerbs()) byId.set(v.id, v);
    for (const v of deriveInteractableVerbs()) byId.set(v.id, v);
    for (const v of deriveLivingActVerbs(game)) byId.set(v.id, v);
  }
  const explicit = game.content.customRegistry<WorldVerbDef>(WORLD_VERBS_REGISTRY)?.all() ?? [];
  for (const v of explicit) {
    byId.set(v.id, { ...v, source: v.source ?? 'registry' });
  }

  return [...byId.values()]
    .filter((v) => {
      if (wantedTarget && !v.targetKinds.includes('*') && !v.targetKinds.includes(wantedTarget)) return false;
      if (wantedMode && !v.modes.includes(wantedMode)) return false;
      if (wantedCategory && v.category.toLowerCase() !== wantedCategory) return false;
      if (era && v.eraTags && v.eraTags.length > 0 && !v.eraTags.includes(era)) return false;
      return true;
    })
    .sort((a, b) => {
      const sa = SOURCE_ORDER[a.source ?? 'registry'];
      const sb = SOURCE_ORDER[b.source ?? 'registry'];
      return sa - sb || a.id.localeCompare(b.id);
    });
}

export function registerWorldVerbs(api: ModApi): void {
  api.defineRegistry<WorldVerbDef>(WORLD_VERBS_REGISTRY);
}
