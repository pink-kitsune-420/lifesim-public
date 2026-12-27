import { COLD_SLEEP, weatherOver } from './grounds';
import { recordMeal } from './digestion';
// Fridge & Freezer Spoilage, Balanced Food Vitamins/Nutrients, Rich HRT (E2/T) & Diabetes/Blood Glucose Physiology.
// 100% deterministic, event-sourced, replay-safe, and setting-free.

import {
  dayOf,
  minuteOfDay,
  type Game,
  type Id,
  type ItemDef,
  type Json,
  type ModApi,
  type RecipeDef,
  owns,
  playerIds,
  isAway,
  type World,
} from '@lifesim/engine';
import { containerContents } from './carry';

export type NutrientKey = 'protein' | 'fiber' | 'vitC' | 'vitD' | 'ironB12' | 'hydration';
export type NutrientProfile = Record<NutrientKey, number>;

export interface NutrientMeta {
  key: NutrientKey;
  label: string;
  short: string;
  remedy: string;
}

export const NUTRIENT_META: readonly NutrientMeta[] = [
  { key: 'protein', label: 'Protein', short: '+Protein', remedy: 'Eat eggs, chicken, salmon, beef, tofu, cheese, or beans.' },
  { key: 'fiber', label: 'Fiber', short: '+Fiber', remedy: 'Eat oats, spinach, berries, sourdough, broccoli, or beans.' },
  { key: 'vitC', label: 'Vitamin C', short: '+Vit C', remedy: 'Eat berries, lemons, peppers, tomatoes, spinach, or a multivitamin.' },
  { key: 'vitD', label: 'Vitamin D', short: '+Vit D', remedy: 'Walk outdoors in daylight, eat salmon/eggs/milk, or take Vitamin D3.' },
  { key: 'ironB12', label: 'Iron & B12', short: '+Iron/B12', remedy: 'Eat beef, spinach, salmon, eggs, beans, or take Iron + B12.' },
  { key: 'hydration', label: 'Hydration', short: '+Hydration', remedy: 'Drink water at the kitchen sink, milk, tea, or electrolytes.' },
];

export interface ShelfLifeSpec {
  /** Hours to go from 100 -> 0 freshness at room temp (pockets/bag/pantry). */
  ambientHours: number;
  /** Hours in Home Fridge. */
  fridgeHours: number;
  /** Hours in Home Freezer. */
  freezerHours: number;
}

const MEAT_LEFTOVER_SHELF: ShelfLifeSpec = { ambientHours: 24, fridgeHours: 96, freezerHours: 720 };
const PRODUCE_DAIRY_SHELF: ShelfLifeSpec = { ambientHours: 48, fridgeHours: 144, freezerHours: 720 };

const PERISHABLE_MAP: Record<string, ShelfLifeSpec> = {
  'ing.chicken': MEAT_LEFTOVER_SHELF,
  'ing.salmon': MEAT_LEFTOVER_SHELF,
  'ing.beef': MEAT_LEFTOVER_SHELF,
  'ing.tofu': MEAT_LEFTOVER_SHELF,
  'leftover-meal': MEAT_LEFTOVER_SHELF,
  'ing.milk': PRODUCE_DAIRY_SHELF,
  'ing.cream': PRODUCE_DAIRY_SHELF,
  'ing.eggs': PRODUCE_DAIRY_SHELF,
  'ing.yogurt': PRODUCE_DAIRY_SHELF,
  'ing.cheddar': PRODUCE_DAIRY_SHELF,
  'ing.parmesan': PRODUCE_DAIRY_SHELF,
  'ing.butter': PRODUCE_DAIRY_SHELF,
  'ing.spinach': PRODUCE_DAIRY_SHELF,
  'ing.berries': PRODUCE_DAIRY_SHELF,
  'ing.mushrooms': PRODUCE_DAIRY_SHELF,
  'ing.tomatoes': PRODUCE_DAIRY_SHELF,
  'ing.basil': PRODUCE_DAIRY_SHELF,
  'ing.peppers': PRODUCE_DAIRY_SHELF,
  'ing.broccoli': PRODUCE_DAIRY_SHELF,
  'ing.lemons': PRODUCE_DAIRY_SHELF,
  'ing.sourdough': PRODUCE_DAIRY_SHELF,
};

export function foodShelfLife(itemId: string): ShelfLifeSpec | null {
  return PERISHABLE_MAP[itemId] ?? null;
}

export function isPerishableItem(itemId: string): boolean {
  return itemId in PERISHABLE_MAP;
}

export type FreshnessState = 'fresh' | 'soon' | 'spoiled';

export interface FreshnessView {
  freshness: number;
  state: FreshnessState;
  perishable: boolean;
  hoursLeft: number | null;
}

export function freshnessMap(game: Game): Record<string, Record<string, number>> {
  return (game.world.flags.foodFreshness as Record<string, Record<string, number>> | undefined) ?? {};
}

/** Under which name what `container` holds is kept. "person" is whoever is playing: the first player's pockets, or another's. */
const boxOf = (world: World, container: string, who = world.playerId): string =>
  container !== 'person' && container !== 'inventory' ? container : playerIds(world)[0] === who ? 'person' : `person:${who}`;

function shelfHoursForContainer(spec: ShelfLifeSpec, containerKey: string): number {
  if (containerKey.startsWith('home:freezer:')) return spec.freezerHours;
  if (containerKey.startsWith('home:fridge:')) return spec.fridgeHours;
  return spec.ambientHours;
}

/** Return live freshness (0..100) and state ('fresh' | 'soon' | 'spoiled') for an item in a container or 'person'. */
export function freshnessOf(game: Game, containerKey: string, itemId: Id): FreshnessView {
  const spec = foodShelfLife(itemId);
  if (!spec) return { freshness: 100, state: 'fresh', perishable: false, hoursLeft: null };
  const key = containerKey === 'inventory' ? 'person' : containerKey;
  const raw = freshnessMap(game)[boxOf(game.world, key)]?.[itemId];
  const freshness = raw === undefined ? 100 : Math.max(0, Math.min(100, Math.round(raw)));
  const state: FreshnessState = freshness < 15 ? 'spoiled' : freshness < 50 ? 'soon' : 'fresh';
  const totalHours = shelfHoursForContainer(spec, key);
  const hoursLeft = state === 'spoiled' ? 0 : Math.max(1, Math.round(((freshness - 15) / 100) * totalHours));
  return { freshness, state, perishable: true, hoursLeft };
}

/** Throw away / compost spoiled food from `containerKey` (either a specific `itemId` or all spoiled items in that container). */
export function discardSpoiledFood(game: Game, who: Id, containerKey: string, itemId?: Id): { ok: boolean; discarded: number; message: string } {
  const key = containerKey === 'inventory' ? 'person' : containerKey;
  const me = game.char(who);
  const items = key === 'person' ? me.inventory : containerContents(game, key);
  const targets = Object.entries(items)
    .filter(([id, qty]) => qty > 0 && (!itemId || id === itemId) && freshnessOf(game, key, id).state === 'spoiled')
    .map(([id, qty]) => ({ id, qty }));

  if (!targets.length) return { ok: false, discarded: 0, message: 'No spoiled food to toss here.' };

  let total = 0;
  for (const t of targets) {
    if (key === 'person') game.give(who, t.id, -t.qty);
    else game.emit('storage.adjust', { container: key, item: t.id, delta: -t.qty });
    game.emit('food.freshness.set', { container: key, item: t.id, freshness: null });
    total += t.qty;
  }
  const msg = `Tossed ${total} spoiled food item${total === 1 ? '' : 's'} into the compost bin.`;
  game.narrate(msg, 'info');
  return { ok: true, discarded: total, message: msg };
}

// ---- Food Vitamins, Nutrients & Glycemic Load --------------------------------------------------

const EMPTY_NUTRIENTS: NutrientProfile = { protein: 0, fiber: 0, vitC: 0, vitD: 0, ironB12: 0, hydration: 0 };

const INGREDIENT_NUTRIENTS: Record<string, Partial<NutrientProfile>> = {
  'ing.chicken': { protein: 28, ironB12: 14 },
  'ing.salmon': { protein: 28, vitD: 36, ironB12: 22 },
  'ing.beef': { protein: 26, ironB12: 30 },
  'ing.tofu': { protein: 22, fiber: 8, ironB12: 12 },
  'ing.eggs': { protein: 16, vitD: 16, ironB12: 18 },
  'ing.milk': { protein: 10, vitD: 18, ironB12: 12, hydration: 18 },
  'ing.yogurt': { protein: 14, vitD: 10, ironB12: 10, hydration: 10 },
  'ing.cream': { vitD: 8, hydration: 6 },
  'ing.cheddar': { protein: 14, vitD: 6, ironB12: 10 },
  'ing.parmesan': { protein: 16, ironB12: 8 },
  'ing.butter': { vitD: 6 },
  'ing.spinach': { fiber: 18, vitC: 24, ironB12: 22, hydration: 8 },
  'ing.berries': { fiber: 18, vitC: 32, hydration: 12 },
  'ing.tomatoes': { fiber: 10, vitC: 24, hydration: 14 },
  'ing.lemons': { vitC: 34, hydration: 8 },
  'ing.peppers': { fiber: 12, vitC: 36, hydration: 10 },
  'ing.broccoli': { protein: 6, fiber: 20, vitC: 32, ironB12: 10 },
  'ing.mushrooms': { protein: 6, fiber: 10, vitD: 14, ironB12: 6 },
  'ing.basil': { vitC: 12, ironB12: 6 },
  'ing.onions': { fiber: 8, vitC: 10 },
  'ing.garlic': { vitC: 8 },
  'ing.potatoes': { fiber: 14, vitC: 16, ironB12: 6 },
  'ing.oats': { protein: 10, fiber: 26, ironB12: 10 },
  'ing.sourdough': { protein: 8, fiber: 14, ironB12: 6 },
  'ing.pasta': { protein: 8, fiber: 8 },
  'ing.rice': { fiber: 6 },
  'ing.tortillas': { fiber: 10 },
  'ing.flour': { fiber: 6 },
  'ing.beans': { protein: 18, fiber: 28, ironB12: 18 },
  'ing.olive-oil': { vitD: 4 },
  'ing.soy-sauce': { protein: 4 },
  'ing.honey': { vitC: 4 },
  'ing.chocolate': { fiber: 6, ironB12: 10 },
  'ing.coffee-beans': { hydration: 8 },
  'instant-noodles': { protein: 6, fiber: 4, hydration: 10 },
  'leftover-meal': { protein: 22, fiber: 16, vitC: 14, vitD: 10, ironB12: 14, hydration: 10 },
  groceries: { protein: 18, fiber: 16, vitC: 14, vitD: 10, ironB12: 12, hydration: 8 },
  // Pharmacy supplements
  'supp.multivitamin': { vitC: 35, vitD: 30, ironB12: 28, fiber: 6 },
  'supp.vitamin-d': { vitD: 55 },
  'supp.iron-b12': { ironB12: 55 },
  'supp.electrolytes': { hydration: 48, vitC: 15 },
};

const INGREDIENT_CARBS: Record<string, number> = {
  'ing.chicken': 0,
  'ing.salmon': 0,
  'ing.beef': 0,
  'ing.tofu': 4,
  'ing.eggs': 1,
  'ing.milk': 12,
  'ing.yogurt': 10,
  'ing.cream': 3,
  'ing.cheddar': 1,
  'ing.parmesan': 1,
  'ing.butter': 0,
  'ing.spinach': 3,
  'ing.berries': 14,
  'ing.tomatoes': 6,
  'ing.lemons': 4,
  'ing.peppers': 6,
  'ing.broccoli': 6,
  'ing.mushrooms': 3,
  'ing.basil': 1,
  'ing.onions': 8,
  'ing.garlic': 2,
  'ing.potatoes': 32,
  'ing.oats': 28,
  'ing.sourdough': 30,
  'ing.pasta': 42,
  'ing.rice': 44,
  'ing.tortillas': 26,
  'ing.flour': 34,
  'ing.beans': 22,
  'ing.olive-oil': 0,
  'ing.soy-sauce': 2,
  'ing.honey': 34,
  'ing.chocolate': 30,
  'ing.coffee-beans': 0,
  'instant-noodles': 46,
  'leftover-meal': 32,
  groceries: 28,
};

export interface GlycemicInfo {
  carbsGrams: number;
  glycemic: 'low' | 'medium' | 'high';
  label: string;
}

export function itemGlycemicLoad(itemId: Id, item?: ItemDef): GlycemicInfo {
  let carbs = INGREDIENT_CARBS[itemId];
  const id = itemId.toLowerCase();
  if (carbs === undefined) {
    if (id.includes('pastry') || id.includes('cake') || id.includes('donut') || id.includes('cookie') || id.includes('muffin')) carbs = 44;
    else if (id.includes('juice') || id.includes('smoothie') || id.includes('soda')) carbs = 32;
    else if (id.includes('sandwich') || id.includes('pie') || id.includes('pasta') || id.includes('curry') || id.includes('bowl')) carbs = 38;
    else if (id.includes('soup') || id.includes('salad')) carbs = 16;
    else if (id.includes('latte')) carbs = 14;
    else if (id.includes('coffee') || id.includes('espresso') || id.includes('tea') || item?.tags.includes('supplement')) carbs = 1;
    else if (id.includes('pint') || id.includes('beer') || id.includes('wine')) carbs = 14;
    else if (item?.tags.includes('food')) carbs = 22;
    else carbs = 0;
  }
  const prof = itemNutrients(itemId, item);
  const sugary = /honey|chocolate|pastry|cake|donut|cookie|muffin|juice|soda|smoothie/.test(id);
  const buffered = prof.protein + prof.fiber >= 20;
  const glycemic: 'low' | 'medium' | 'high' = carbs <= 12 ? 'low' : sugary || (carbs >= 36 && !buffered) ? 'high' : 'medium';
  const label = glycemic === 'low' ? `Low GI · ${carbs}g carbs` : glycemic === 'medium' ? `Med GI · ${carbs}g carbs` : `High GI · ${carbs}g carbs`;
  return { carbsGrams: carbs, glycemic, label };
}

export function recipeGlycemicLoad(recipe: RecipeDef): GlycemicInfo {
  let totalCarbs = 0;
  for (const [id, qty] of Object.entries(recipe.ingredients)) {
    totalCarbs += itemGlycemicLoad(id).carbsGrams * qty;
  }
  const div = Math.max(1, Math.min(2.5, (recipe.portions ?? 1) * 0.8));
  const carbsGrams = Math.round(totalCarbs / div);
  const prof = recipeNutrients(recipe);
  const buffered = prof.protein + prof.fiber >= 28;
  const glycemic: 'low' | 'medium' | 'high' = carbsGrams <= 16 ? 'low' : carbsGrams >= 44 && !buffered ? 'high' : 'medium';
  const label =
    glycemic === 'low'
      ? `Low GI · ~${carbsGrams}g carbs`
      : glycemic === 'medium'
        ? `Med GI · ~${carbsGrams}g carbs`
        : `High GI · ~${carbsGrams}g carbs`;
  return { carbsGrams, glycemic, label };
}

export function itemNutrients(itemId: Id, item?: ItemDef): NutrientProfile {
  const direct = INGREDIENT_NUTRIENTS[itemId];
  if (direct) return { ...EMPTY_NUTRIENTS, ...direct };
  const id = itemId.toLowerCase();
  const tags = item?.tags ?? [];
  if (id.includes('coffee') || id.includes('espresso') || id.includes('latte')) {
    return { ...EMPTY_NUTRIENTS, hydration: 12, protein: id.includes('latte') ? 6 : 0 };
  }
  if (id.includes('tea') || id.includes('juice') || id.includes('smoothie')) {
    return { ...EMPTY_NUTRIENTS, hydration: 22, vitC: id.includes('juice') || id.includes('smoothie') ? 26 : 6 };
  }
  if (id.includes('pint') || id.includes('beer') || id.includes('wine')) {
    return { ...EMPTY_NUTRIENTS, hydration: -8 };
  }
  if (id.includes('sandwich') || id.includes('pie') || id.includes('bowl') || id.includes('curry') || id.includes('soup')) {
    return { protein: 20, fiber: 14, vitC: 12, vitD: 6, ironB12: 14, hydration: 12 };
  }
  if (id.includes('pastry') || id.includes('cake') || id.includes('donut')) {
    return { protein: 4, fiber: 4, vitC: 0, vitD: 4, ironB12: 4, hydration: 0 };
  }
  if (tags.includes('food')) {
    return { protein: 10, fiber: 8, vitC: 6, vitD: 4, ironB12: 6, hydration: 6 };
  }
  return { ...EMPTY_NUTRIENTS };
}

/** Aggregate nutrient profile for a RecipeDef (summed from ingredients with optional quality multiplier). */
export function recipeNutrients(recipe: RecipeDef, qualityMult = 1): NutrientProfile {
  const sum: NutrientProfile = { ...EMPTY_NUTRIENTS };
  const mult = Math.max(0.7, Math.min(1.25, qualityMult));
  for (const [id, qty] of Object.entries(recipe.ingredients)) {
    const n = itemNutrients(id);
    for (const k of Object.keys(sum) as NutrientKey[]) {
      sum[k] += n[k] * qty;
    }
  }
  const div = Math.max(1, Math.min(2, (recipe.portions ?? 1) * 0.75));
  for (const k of Object.keys(sum) as NutrientKey[]) {
    sum[k] = Math.min(60, Math.round((sum[k] / div) * mult));
  }
  return sum;
}

/** Return up to `max` concise nutrient badge strings for UI cards (e.g. ['+Protein', '+Vit D']). */
export function topNutrientBadges(profile: NutrientProfile, max = 3): string[] {
  return NUTRIENT_META.filter((m) => profile[m.key] >= 12)
    .sort((a, b) => profile[b.key] - profile[a.key])
    .slice(0, max)
    .map((m) => m.short);
}

// ---- Character Physiology, Rich HRT (E2/T), & Diabetes / Blood Glucose -------------------------

export interface HormoneState {
  /** Stress hormone (0..100; optimal 18..48; high = stressed/wired). */
  cortisol: number;
  /** Circadian sleep hormone (0..100; naturally peaks 22:00..05:00). */
  melatonin: number;
  /** Blood sugar / metabolic stability (0..100; optimal 55..95). */
  bloodSugar: number;
  /** Mood neurotransmitter balance (0..100; higher = steady bright mood). */
  serotonin: number;
  /** Immune resilience (0..100; reduces flu catch chance & speeds recovery). */
  immunity: number;
}

export type CycleMode = 'off' | 'natural' | 'estrogen-hrt' | 'testosterone-hrt';
export type HrtRoute = 'pills' | 'patches' | 'gel' | 'injections';
export type AntiAndrogen = 'none' | 'spiro' | 'cypro' | 'bica';

export interface HrtRouteSpec {
  id: HrtRoute;
  label: string;
  short: string;
  intervalHours: number;
  intervalLabel: string;
  e2Peak: number;
  e2Trough: number;
  tPeak: number;
  tTrough: number;
  forEstrogen: boolean;
  forTestosterone: boolean;
  note: string;
}

export const HRT_ROUTES: readonly HrtRouteSpec[] = [
  {
    id: 'pills',
    label: 'Oral / Sublingual Pills',
    short: 'Pills (12h)',
    intervalHours: 12,
    intervalLabel: 'every 12h',
    e2Peak: 225,
    e2Trough: 98,
    tPeak: 580,
    tTrough: 380,
    forEstrogen: true,
    forTestosterone: false,
    note: 'Taken twice daily; brisk rise and easy dose adjustments.',
  },
  {
    id: 'gel',
    label: 'Daily Topical Gel',
    short: 'Gel (24h)',
    intervalHours: 24,
    intervalLabel: 'daily',
    e2Peak: 195,
    e2Trough: 125,
    tPeak: 680,
    tTrough: 500,
    forEstrogen: true,
    forTestosterone: true,
    note: 'Applied once daily; gentle transdermal curve with low peaks and troughs.',
  },
  {
    id: 'patches',
    label: 'Transdermal Patches',
    short: 'Patches (3.5d)',
    intervalHours: 84,
    intervalLabel: 'every 3.5 days',
    e2Peak: 185,
    e2Trough: 138,
    tPeak: 640,
    tTrough: 495,
    forEstrogen: true,
    forTestosterone: true,
    note: 'Changed twice a week (84h); remarkably steady day-to-day levels.',
  },
  {
    id: 'injections',
    label: 'Weekly Injections',
    short: 'Injections (7d)',
    intervalHours: 168,
    intervalLabel: 'weekly',
    e2Peak: 270,
    e2Trough: 145,
    tPeak: 820,
    tTrough: 460,
    forEstrogen: true,
    forTestosterone: true,
    note: 'Once weekly (7 days); strong steady levels that also support estradiol monotherapy.',
  },
];

export const ANTI_ANDROGEN_OPTIONS: readonly { id: AntiAndrogen; label: string; desc: string }[] = [
  { id: 'none', label: 'None (Monotherapy)', desc: 'Steady estradiol alone suppresses testosterone (works best on injections/patches).' },
  { id: 'spiro', label: 'Spironolactone', desc: 'Blocks androgen receptors & lowers T — stay hydrated!' },
  { id: 'cypro', label: 'Cyproterone Acetate', desc: 'Strong testosterone suppression across all estradiol routes.' },
  { id: 'bica', label: 'Bicalutamide', desc: 'Selective androgen receptor blocker with a smooth daily feel.' },
];

export function hrtRouteSpec(route?: HrtRoute): HrtRouteSpec {
  return HRT_ROUTES.find((r) => r.id === route) ?? HRT_ROUTES[0]!;
}

export interface CycleState {
  mode: CycleMode;
  /** 1..28 for natural cycle. */
  cycleDay: number;
  /** Last game minute an HRT dose was taken (if on HRT). */
  lastDoseAt?: number;
  /** Delivery route when on HRT. */
  route?: HrtRoute;
  /** Optional anti-androgen adjunct for Estrogen HRT. */
  antiAndrogen?: AntiAndrogen;
  /** Optional evening bioidentical progesterone for Estrogen HRT. */
  progesterone?: boolean;
  /** Remaining doses in current home prescription supply. */
  dosesLeft?: number;
  /** Total HRT doses logged. */
  dosesLogged?: number;
  /** Game day HRT was started. */
  startedDay?: number;
  /** Unlocked affirming milestone IDs. */
  milestones?: string[];
  /** Live Estradiol level in pg/mL. */
  estradiolPgMl?: number;
  /** Live Testosterone level in ng/dL. */
  testosteroneNgDl?: number;
  /** Last GP clinic bloodwork minute & summary. */
  lastLabAt?: number;
  lastLabSummary?: string;
}

export type DiabetesMode = 'none' | 'type1' | 'type2';
export type GlucoseUnit = 'mgdl' | 'mmol';

export interface DiabetesState {
  mode: DiabetesMode;
  unit: GlucoseUnit;
  /** Current blood glucose in mg/dL (non-diabetic normal ~80..125; diabetic target 70..180). */
  glucoseMgDl: number;
  /** Previous reading for trend arrow. */
  prevGlucoseMgDl: number;
  /** Continuous Glucose Monitor sensor worn (shows live reading + trend in HUD). */
  cgmWorn: boolean;
  /** Active rapid-acting insulin buffer (decays over ~3-4h). */
  insulinOnBoard: number;
  /** Last game minute daily basal insulin (T1) or Metformin (T2) was taken. */
  lastDailyMedAt?: number;
  /** Supplies on hand (refillable at pharmacy). */
  insulinDoses: number;
  glucoseTabs: number;
  metforminTabs: number;
  /** Rolling hourly glucose readings (max 48) for Time-in-Range & Est. A1C. */
  samples: number[];
}

export interface CharacterVitals {
  nutrients: NutrientProfile;
  hormones: HormoneState;
  cycle: CycleState;
  diabetes: DiabetesState;
}

export const DEFAULT_DIABETES: DiabetesState = {
  mode: 'none',
  unit: 'mgdl',
  glucoseMgDl: 96,
  prevGlucoseMgDl: 96,
  cgmWorn: false,
  insulinOnBoard: 0,
  insulinDoses: 0,
  glucoseTabs: 0,
  metforminTabs: 0,
  samples: [],
};

export const DEFAULT_VITALS: CharacterVitals = {
  nutrients: { protein: 68, fiber: 64, vitC: 66, vitD: 62, ironB12: 66, hydration: 72 },
  hormones: { cortisol: 30, melatonin: 25, bloodSugar: 74, serotonin: 70, immunity: 74 },
  cycle: { mode: 'off', cycleDay: 8 },
  diabetes: { ...DEFAULT_DIABETES },
};

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v * 10) / 10));
const clampRange = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v * 10) / 10));

export function vitalsOf(game: Game, who: Id): CharacterVitals {
  const c = game.world.characters[who];
  const raw = c?.flags.vitals as unknown as Partial<CharacterVitals> | undefined;
  return {
    nutrients: { ...DEFAULT_VITALS.nutrients, ...(raw?.nutrients ?? {}) },
    hormones: { ...DEFAULT_VITALS.hormones, ...(raw?.hormones ?? {}) },
    cycle: { ...DEFAULT_VITALS.cycle, ...(raw?.cycle ?? {}) },
    diabetes: {
      ...DEFAULT_DIABETES,
      ...(raw?.diabetes ?? {}),
      samples: Array.isArray(raw?.diabetes?.samples) ? [...raw.diabetes.samples] : [],
    },
  };
}

export function formatGlucose(mgDl: number, unit: GlucoseUnit = 'mgdl'): string {
  const rounded = Math.round(mgDl);
  if (unit === 'mmol') return `${(rounded / 18.0182).toFixed(1)} mmol/L`;
  return `${rounded} mg/dL`;
}

export function glucoseTrend(cur: number, prev: number): { arrow: '↑' | '↗' | '→' | '↘' | '↓'; label: string } {
  const diff = cur - prev;
  if (diff >= 24) return { arrow: '↑', label: 'Rising fast' };
  if (diff >= 10) return { arrow: '↗', label: 'Rising' };
  if (diff <= -24) return { arrow: '↓', label: 'Falling fast' };
  if (diff <= -10) return { arrow: '↘', label: 'Falling' };
  return { arrow: '→', label: 'Steady' };
}

function stabilityFromGlucose(mgDl: number): number {
  if (mgDl >= 75 && mgDl <= 135) return clamp(92 - Math.abs(mgDl - 102) * 0.25, 76, 95);
  if (mgDl > 135 && mgDl <= 180) return clamp(76 - (mgDl - 135) * 0.35, 58, 76);
  if (mgDl > 180) return clamp(58 - (mgDl - 180) * 0.45, 18, 58);
  return clamp(72 - (75 - mgDl) * 2.2, 16, 72);
}

export interface DiabetesReport {
  mode: DiabetesMode;
  modeLabel: string;
  unit: GlucoseUnit;
  glucoseMgDl: number;
  formatted: string;
  trend: { arrow: '↑' | '↗' | '→' | '↘' | '↓'; label: string };
  band: 'low' | 'in-range' | 'elevated' | 'high';
  bandWord: string;
  tone: 'good' | 'ok' | 'warn';
  cgmWorn: boolean;
  insulinOnBoard: number;
  dailyMedLabel: string;
  dailyMedDue: boolean;
  insulinDoses: number;
  glucoseTabs: number;
  metforminTabs: number;
  timeInRangePct: number;
  estimatedA1c: number;
  hint: string;
}

export function diabetesReport(game: Game, d: DiabetesState): DiabetesReport {
  const mg = Math.round(d.glucoseMgDl);
  const trend = glucoseTrend(mg, d.prevGlucoseMgDl);
  const band: DiabetesReport['band'] = mg < 70 ? 'low' : mg <= 155 ? 'in-range' : mg <= 205 ? 'elevated' : 'high';
  const bandWord = band === 'low' ? 'Low (Hypo)' : band === 'in-range' ? 'In Range' : band === 'elevated' ? 'Elevated' : 'High (Hyper)';
  const tone: 'good' | 'ok' | 'warn' = band === 'in-range' ? 'good' : band === 'elevated' ? 'ok' : 'warn';
  const samples = d.samples.length ? d.samples : [mg];
  const inRangeCount = samples.filter((s) => s >= 70 && s <= 180).length;
  const timeInRangePct = Math.round((inRangeCount / samples.length) * 100);
  const meanMg = samples.reduce((a, b) => a + b, 0) / samples.length;
  const estimatedA1c = Math.round(((meanMg + 46.7) / 28.7) * 10) / 10;
  const hoursSinceMed = d.lastDailyMedAt !== undefined ? (game.world.time - d.lastDailyMedAt) / 60 : null;
  const dailyMedDue = d.mode !== 'none' && (hoursSinceMed === null || hoursSinceMed >= 24);
  const dailyMedLabel = d.mode === 'type1' ? 'Basal Insulin' : 'Metformin';
  const modeLabel = d.mode === 'type1' ? 'Type 1 Diabetes' : d.mode === 'type2' ? 'Type 2 Diabetes' : 'Non-diabetic';

  let hint = 'Glucose is sitting comfortably in target range.';
  if (band === 'low') hint = 'Low blood sugar — take a Glucose Tablet or eat a carb snack right away.';
  else if (band === 'high')
    hint =
      d.mode === 'type1'
        ? 'High glucose — dose rapid insulin, drink water, or take a gentle walk.'
        : 'High glucose — drink water, walk outdoors, or take insulin/Metformin.';
  else if (band === 'elevated') hint = 'Mild post-meal rise — hydration, protein/fiber, or light movement helps bring it down.';

  return {
    mode: d.mode,
    modeLabel,
    unit: d.unit,
    glucoseMgDl: mg,
    formatted: formatGlucose(mg, d.unit),
    trend,
    band,
    bandWord,
    tone,
    cgmWorn: d.cgmWorn,
    insulinOnBoard: Math.round(d.insulinOnBoard * 10) / 10,
    dailyMedLabel,
    dailyMedDue,
    insulinDoses: d.insulinDoses,
    glucoseTabs: d.glucoseTabs,
    metforminTabs: d.metforminTabs,
    timeInRangePct,
    estimatedA1c,
    hint,
  };
}

function naturalHormoneTargets(cycleDay: number): { e2: number; t: number } {
  const d = ((cycleDay - 1) % 28) + 1;
  if (d <= 5) return { e2: 48, t: 28 };
  if (d <= 12) return { e2: 115 + (d - 6) * 16, t: 34 };
  if (d <= 16) return { e2: 235, t: 42 };
  return { e2: 125 - (d - 17) * 5, t: 30 };
}

export interface HrtMilestoneInfo {
  id: string;
  label: string;
  note: string;
}

export const HRT_MILESTONES: readonly HrtMilestoneInfo[] = [
  { id: 'first-dose', label: 'First logged dose', note: 'Beginning your hormone routine — quiet relief and a fresh rhythm.' },
  { id: 'steady-week', label: 'First steady week', note: 'Consistent dosing keeps levels smooth; mood and comfort feel more aligned.' },
  { id: 'first-labs', label: 'First GP lab check', note: 'Checked estradiol and testosterone panels with the clinic doctor.' },
  { id: 'steady-month', label: 'Steady rhythm milestone', note: 'Your hormone schedule is second nature — sustained balance and ease.' },
];

export interface CyclePhaseInfo {
  mode: CycleMode;
  label: string;
  phase: string;
  day?: number;
  summary: string;
  doseDue?: boolean;
  hoursUntilNext?: number;
  route?: HrtRoute;
  routeLabel?: string;
  antiAndrogen?: AntiAndrogen;
  progesterone?: boolean;
  dosesLeft?: number;
  dosesLogged?: number;
  estradiolPgMl?: number;
  testosteroneNgDl?: number;
  e2Target?: string;
  tTarget?: string;
  inTargetRange?: boolean;
  milestones?: HrtMilestoneInfo[];
  lastLabSummary?: string;
}

export function cyclePhaseOf(game: Game, cycle: CycleState): CyclePhaseInfo {
  if (cycle.mode === 'off') {
    return { mode: 'off', label: 'Off', phase: 'Not tracked', summary: 'Optional cycle or HRT tracking is turned off.' };
  }
  if (cycle.mode === 'estrogen-hrt' || cycle.mode === 'testosterone-hrt') {
    const isE = cycle.mode === 'estrogen-hrt';
    const label = isE ? 'Estrogen HRT' : 'Testosterone HRT';
    const spec = hrtRouteSpec(cycle.route ?? (isE ? 'pills' : 'injections'));
    const hoursSince = cycle.lastDoseAt !== undefined ? Math.floor((game.world.time - cycle.lastDoseAt) / 60) : null;
    const doseDue = hoursSince === null || hoursSince >= spec.intervalHours;
    const hoursUntilNext = hoursSince === null ? 0 : Math.max(0, spec.intervalHours - hoursSince);
    const e2 = Math.round(cycle.estradiolPgMl ?? (isE ? 145 : 32));
    const t = Math.round(cycle.testosteroneNgDl ?? (isE ? 30 : 580));
    const inTargetRange = isE ? e2 >= 90 && e2 <= 300 && t <= 55 : t >= 350 && t <= 950;
    const unlockedIds = new Set(cycle.milestones ?? []);
    const milestones = HRT_MILESTONES.filter((m) => unlockedIds.has(m.id));
    const aa = cycle.antiAndrogen ?? (isE ? 'spiro' : 'none');

    let summary: string;
    if (hoursSince === null) {
      summary = `${spec.label} (${spec.intervalLabel}). Log your first dose to start your ${label} curve.`;
    } else if (doseDue) {
      summary = `Last dose ${hoursSince}h ago (${spec.label}) — ready for your scheduled dose.`;
    } else {
      summary = `${spec.label} · Next dose in ~${hoursUntilNext}h.${inTargetRange ? ' Hormone levels are sitting cleanly in target range.' : ' Levels are adjusting toward target range.'}`;
    }

    return {
      mode: cycle.mode,
      label,
      phase: doseDue ? 'Dose due' : inTargetRange ? 'In target range' : 'Adjusting',
      summary,
      doseDue,
      hoursUntilNext,
      route: spec.id,
      routeLabel: spec.label,
      antiAndrogen: isE ? aa : 'none',
      progesterone: isE ? !!cycle.progesterone : false,
      dosesLeft: cycle.dosesLeft ?? 14,
      dosesLogged: cycle.dosesLogged ?? 0,
      estradiolPgMl: e2,
      testosteroneNgDl: t,
      e2Target: isE ? '100–250 pg/mL' : '20–50 pg/mL',
      tTarget: isE ? '< 50 ng/dL' : '400–850 ng/dL',
      inTargetRange,
      milestones,
      lastLabSummary: cycle.lastLabSummary,
    };
  }
  const d = ((cycle.cycleDay - 1) % 28) + 1;
  const nat = naturalHormoneTargets(d);
  const e2 = Math.round(cycle.estradiolPgMl ?? nat.e2);
  const t = Math.round(cycle.testosteroneNgDl ?? nat.t);
  if (d <= 5) {
    return {
      mode: 'natural',
      label: 'Natural 28-day cycle',
      phase: 'Menstrual',
      day: d,
      estradiolPgMl: e2,
      testosteroneNgDl: t,
      e2Target: '30–250 pg/mL',
      tTarget: '15–55 ng/dL',
      summary: 'Lower baseline energy & extra iron demand — warm meals, iron-rich foods, and gentle rest help.',
    };
  }
  if (d <= 13) {
    return {
      mode: 'natural',
      label: 'Natural 28-day cycle',
      phase: 'Follicular',
      day: d,
      estradiolPgMl: e2,
      testosteroneNgDl: t,
      e2Target: '30–250 pg/mL',
      tTarget: '15–55 ng/dL',
      summary: 'Rising estradiol, sharper focus, and upbeat recovery — great stretch for workouts or projects.',
    };
  }
  if (d <= 16) {
    return {
      mode: 'natural',
      label: 'Natural 28-day cycle',
      phase: 'Ovulatory',
      day: d,
      estradiolPgMl: e2,
      testosteroneNgDl: t,
      e2Target: '30–250 pg/mL',
      tTarget: '15–55 ng/dL',
      summary: 'Peak estradiol, social warmth, stamina, and steady mood chemistry.',
    };
  }
  return {
    mode: 'natural',
    label: 'Natural 28-day cycle',
    phase: 'Luteal',
    day: d,
    estradiolPgMl: e2,
    testosteroneNgDl: t,
    e2Target: '30–250 pg/mL',
    tTarget: '15–55 ng/dL',
    summary: 'Gradually winding down — steady protein/fiber meals and lower stress keep mood smooth.',
  };
}

/** Immunity catch-risk multiplier for `mods/health` (0.55 when strong, up to 1.3 when depleted). */
export function immuneRiskMultiplier(game: Game, who: Id): number {
  const imm = vitalsOf(game, who).hormones.immunity;
  if (imm >= 75) return 0.55;
  if (imm >= 55) return 0.85;
  if (imm >= 35) return 1.05;
  return 1.3;
}

export interface VitalsReport {
  vitals: CharacterVitals;
  nutrients: (NutrientMeta & { value: number; word: string; tone: 'good' | 'ok' | 'low' })[];
  hormones: {
    id: keyof HormoneState;
    label: string;
    value: number;
    word: string;
    tone: 'good' | 'ok' | 'warn';
    hint: string;
  }[];
  cycle: CyclePhaseInfo;
  diabetes: DiabetesReport;
  avgNutrition: number;
}

export function vitalsReport(game: Game, who: Id): VitalsReport {
  const vitals = vitalsOf(game, who);
  const n = vitals.nutrients;
  const h = vitals.hormones;
  const diab = diabetesReport(game, vitals.diabetes);

  const nutrients = NUTRIENT_META.map((m) => {
    const value = Math.round(n[m.key]);
    const tone: 'good' | 'ok' | 'low' = value >= 65 ? 'good' : value >= 30 ? 'ok' : 'low';
    const word = value >= 75 ? 'Optimal' : value >= 50 ? 'Good' : value >= 30 ? 'Fair' : 'Low';
    return { ...m, value, word, tone };
  });

  const avgNutrition = Math.round(nutrients.reduce((s, x) => s + x.value, 0) / nutrients.length);

  const hormones: VitalsReport['hormones'] = [
    {
      id: 'cortisol',
      label: 'Cortisol (Stress)',
      value: Math.round(h.cortisol),
      word: h.cortisol <= 45 ? 'Calm' : h.cortisol <= 68 ? 'Elevated' : 'High',
      tone: h.cortisol <= 45 ? 'good' : h.cortisol <= 68 ? 'ok' : 'warn',
      hint: h.cortisol > 55 ? 'Unwind on the couch, go for a walk, or get a full night of sleep.' : 'Healthy low stress baseline.',
    },
    {
      id: 'melatonin',
      label: 'Melatonin (Circadian)',
      value: Math.round(h.melatonin),
      word: h.melatonin >= 65 ? 'Sleep window' : h.melatonin >= 35 ? 'Transitioning' : 'Daytime alert',
      tone: 'good',
      hint: 'Peaks naturally after 21:00; late caffeine or all-nighters blunt nighttime melatonin.',
    },
    {
      id: 'bloodSugar',
      label: diab.mode !== 'none' ? `Blood Glucose (${diab.formatted} ${diab.trend.arrow})` : 'Blood Sugar Stability',
      value: Math.round(h.bloodSugar),
      word: diab.mode !== 'none' ? diab.bandWord : h.bloodSugar >= 60 ? 'Steady' : h.bloodSugar >= 35 ? 'Dipping' : 'Low',
      tone: diab.mode !== 'none' ? diab.tone : h.bloodSugar >= 60 ? 'good' : h.bloodSugar >= 35 ? 'ok' : 'warn',
      hint:
        diab.mode !== 'none'
          ? diab.hint
          : h.bloodSugar < 55
            ? 'Eat a balanced meal with protein and fiber to steady energy.'
            : `Smooth metabolic energy (${diab.formatted}).`,
    },
    {
      id: 'serotonin',
      label: 'Serotonin & Dopamine',
      value: Math.round(h.serotonin),
      word: h.serotonin >= 68 ? 'Buoyant' : h.serotonin >= 42 ? 'Steady' : 'Flat',
      tone: h.serotonin >= 68 ? 'good' : h.serotonin >= 42 ? 'ok' : 'warn',
      hint: h.serotonin < 50 ? 'Sunlight outdoors, exercise, good food, or chatting with friends lifts mood chemistry.' : 'Healthy mood chemistry.',
    },
    {
      id: 'immunity',
      label: 'Immune Resilience',
      value: Math.round(h.immunity),
      word: h.immunity >= 70 ? 'Strong' : h.immunity >= 45 ? 'Normal' : 'Vulnerable',
      tone: h.immunity >= 70 ? 'good' : h.immunity >= 45 ? 'ok' : 'warn',
      hint: h.immunity < 55 ? 'Boost Vitamin C, Vitamin D, Protein, and sleep to lower flu risk.' : 'Actively lowers flu risk and aids recovery.',
    },
  ];

  return { vitals, nutrients, hormones, cycle: cyclePhaseOf(game, vitals.cycle), diabetes: diab, avgNutrition };
}

function syncDiabetesConditions(game: Game, who: Id, d: DiabetesState): void {
  if (!game.world.characters[who]?.isPlayer) return;
  if (d.mode === 'none') {
    game.removeCondition(who, 'low-blood-sugar');
    game.removeCondition(who, 'high-blood-sugar');
    return;
  }
  if (d.glucoseMgDl < 70 && game.content.conditions.has('low-blood-sugar')) {
    game.addCondition(who, 'low-blood-sugar', 2);
  } else if (d.glucoseMgDl >= 74) {
    game.removeCondition(who, 'low-blood-sugar');
  }
  if (d.glucoseMgDl > 210 && game.content.conditions.has('high-blood-sugar')) {
    game.addCondition(who, 'high-blood-sugar', 3);
  } else if (d.glucoseMgDl <= 185) {
    game.removeCondition(who, 'high-blood-sugar');
  }
}

/** Absorb nutrients & metabolic / blood glucose effects from eating or drinking (event-sourced). */
export function absorbNutrients(
  game: Game,
  who: Id,
  profile: Partial<NutrientProfile>,
  opts?: { sugary?: boolean; caffeinated?: boolean; carbsGrams?: number },
): void {
  const cur = vitalsOf(game, who);
  const nextN: NutrientProfile = { ...cur.nutrients };
  for (const k of Object.keys(nextN) as NutrientKey[]) {
    const delta = profile[k] ?? 0;
    if (delta !== 0) nextN[k] = clamp(nextN[k] + delta);
  }
  const proteinFiber = (profile.protein ?? 0) + (profile.fiber ?? 0);
  const carbs = opts?.carbsGrams ?? (opts?.sugary ? 32 : proteinFiber >= 18 ? 22 : 14);
  const buffer = Math.min(0.45, proteinFiber * 0.012);

  // Blood glucose reaction (works seamlessly for non-diabetics, Type 1, and Type 2)
  const d = { ...cur.diabetes };
  const prevMg = d.glucoseMgDl;
  if (carbs > 0) {
    if (d.mode === 'none') {
      const rise = Math.round(Math.min(26, carbs * 0.55 * (1 - buffer)));
      d.glucoseMgDl = clampRange(d.glucoseMgDl + rise, 76, 138);
    } else if (d.mode === 'type1') {
      const iobDamp = Math.max(0.35, 1 - d.insulinOnBoard * 0.18);
      const rise = Math.round(carbs * (opts?.sugary ? 2.15 : 1.75) * (1 - buffer) * iobDamp);
      d.glucoseMgDl = clampRange(d.glucoseMgDl + rise, 54, 310);
    } else {
      const metActive = d.lastDailyMedAt !== undefined && game.world.time - d.lastDailyMedAt < 24 * 60;
      const iobDamp = Math.max(0.45, 1 - d.insulinOnBoard * 0.16);
      const rise = Math.round(carbs * (opts?.sugary ? 1.65 : 1.3) * (1 - buffer) * (metActive ? 0.68 : 1) * iobDamp);
      d.glucoseMgDl = clampRange(d.glucoseMgDl + rise, 58, 300);
    }
    d.prevGlucoseMgDl = prevMg;
  }

  const bsDelta = opts?.sugary ? (proteinFiber >= 10 ? 6 : -4) : Math.min(18, Math.max(4, Math.round(proteinFiber * 0.45)));
  const nextBloodSugar = d.mode !== 'none' ? stabilityFromGlucose(d.glucoseMgDl) : clamp(cur.hormones.bloodSugar + bsDelta);

  const nextH: HormoneState = {
    ...cur.hormones,
    bloodSugar: nextBloodSugar,
    cortisol: clamp(cur.hormones.cortisol + (opts?.caffeinated ? 7 : -2)),
    melatonin: clamp(cur.hormones.melatonin + (opts?.caffeinated ? -12 : 0)),
    serotonin: clamp(cur.hormones.serotonin + (proteinFiber >= 15 ? 4 : 1)),
    immunity: clamp(nextN.vitC * 0.28 + nextN.vitD * 0.25 + nextN.protein * 0.22 + (100 - cur.hormones.cortisol) * 0.25),
  };
  game.emit('vitals.update', { who, vitals: { ...cur, nutrients: nextN, hormones: nextH, diabetes: d } as unknown as Json });
  syncNutritionConditions(game, who, nextN);
  syncDiabetesConditions(game, who, d);
}

function syncNutritionConditions(game: Game, who: Id, n: NutrientProfile): void {
  if (!game.world.characters[who]?.isPlayer) return;
  const avg = (n.protein + n.fiber + n.vitC + n.vitD + n.ironB12 + n.hydration) / 6;
  if (avg >= 72 && game.content.conditions.has('well-nourished')) {
    game.addCondition(who, 'well-nourished', 6);
  }
  if (n.vitC >= 72 && n.vitD >= 68 && game.content.conditions.has('immune-boost')) {
    game.addCondition(who, 'immune-boost', 8);
  }
}

export interface HrtSetupOptions {
  startDay?: number;
  route?: HrtRoute;
  antiAndrogen?: AntiAndrogen;
  progesterone?: boolean;
}

export function setCycleMode(game: Game, who: Id, mode: CycleMode, startDayOrOpts?: number | HrtSetupOptions): void {
  const cur = vitalsOf(game, who);
  const opts: HrtSetupOptions = typeof startDayOrOpts === 'number' ? { startDay: startDayOrOpts } : (startDayOrOpts ?? {});
  const cycleDay = opts.startDay ?? cur.cycle.cycleDay ?? 8;

  if (mode === 'off') {
    const cycle: CycleState = { mode: 'off', cycleDay };
    game.emit('vitals.update', { who, vitals: { ...cur, cycle } as unknown as Json });
    game.removeCondition(who, 'hormone-harmony');
    return;
  }

  if (mode === 'natural') {
    const nat = naturalHormoneTargets(cycleDay);
    const cycle: CycleState = { mode: 'natural', cycleDay, estradiolPgMl: nat.e2, testosteroneNgDl: nat.t };
    game.emit('vitals.update', { who, vitals: { ...cur, cycle } as unknown as Json });
    return;
  }

  const isE = mode === 'estrogen-hrt';
  const defaultRoute: HrtRoute = isE ? 'pills' : 'injections';
  let route = opts.route ?? cur.cycle.route ?? defaultRoute;
  if (!isE && route === 'pills') route = 'injections';
  const sameMode = cur.cycle.mode === mode;
  const cycle: CycleState = {
    mode,
    cycleDay,
    route,
    antiAndrogen: isE ? (opts.antiAndrogen ?? (sameMode ? cur.cycle.antiAndrogen : 'spiro') ?? 'spiro') : 'none',
    progesterone: isE ? (opts.progesterone ?? (sameMode ? cur.cycle.progesterone : false) ?? false) : false,
    lastDoseAt: sameMode ? cur.cycle.lastDoseAt : undefined,
    dosesLeft: sameMode && cur.cycle.dosesLeft !== undefined ? cur.cycle.dosesLeft : route === 'injections' ? 8 : 14,
    dosesLogged: sameMode ? (cur.cycle.dosesLogged ?? 0) : 0,
    startedDay: sameMode ? (cur.cycle.startedDay ?? dayOf(game.world.time)) : dayOf(game.world.time),
    milestones: sameMode ? [...(cur.cycle.milestones ?? [])] : [],
    estradiolPgMl: sameMode && cur.cycle.estradiolPgMl !== undefined ? cur.cycle.estradiolPgMl : isE ? 132 : 34,
    testosteroneNgDl: sameMode && cur.cycle.testosteroneNgDl !== undefined ? cur.cycle.testosteroneNgDl : isE ? 34 : 560,
    lastLabAt: cur.cycle.lastLabAt,
    lastLabSummary: cur.cycle.lastLabSummary,
  };
  game.emit('vitals.update', { who, vitals: { ...cur, cycle } as unknown as Json });
}

export function configureHrt(
  game: Game,
  who: Id,
  patch: { route?: HrtRoute; antiAndrogen?: AntiAndrogen; progesterone?: boolean },
): { ok: boolean; message: string } {
  const cur = vitalsOf(game, who);
  if (cur.cycle.mode !== 'estrogen-hrt' && cur.cycle.mode !== 'testosterone-hrt') {
    return { ok: false, message: 'Enable Estrogen or Testosterone HRT first.' };
  }
  const isE = cur.cycle.mode === 'estrogen-hrt';
  let route = patch.route ?? cur.cycle.route ?? (isE ? 'pills' : 'injections');
  if (!isE && route === 'pills') route = 'injections';
  const antiAndrogen = isE ? (patch.antiAndrogen ?? cur.cycle.antiAndrogen ?? 'spiro') : 'none';
  const progesterone = isE ? (patch.progesterone ?? cur.cycle.progesterone ?? false) : false;
  const nextCycle: CycleState = { ...cur.cycle, route, antiAndrogen, progesterone };
  game.emit('vitals.update', { who, vitals: { ...cur, cycle: nextCycle } as unknown as Json });
  const spec = hrtRouteSpec(route);
  return {
    ok: true,
    message: `Updated HRT regimen: ${spec.label}${isE && antiAndrogen !== 'none' ? ` + ${ANTI_ANDROGEN_OPTIONS.find((a) => a.id === antiAndrogen)?.label}` : ''}${isE && progesterone ? ' + Progesterone' : ''}.`,
  };
}

export function takeHrtDose(game: Game, who: Id): { ok: boolean; message: string } {
  const cur = vitalsOf(game, who);
  if (cur.cycle.mode !== 'estrogen-hrt' && cur.cycle.mode !== 'testosterone-hrt') {
    return { ok: false, message: 'HRT tracking is not enabled.' };
  }
  const isE = cur.cycle.mode === 'estrogen-hrt';
  const label = isE ? 'Estrogen HRT' : 'Testosterone HRT';
  const spec = hrtRouteSpec(cur.cycle.route ?? (isE ? 'pills' : 'injections'));
  const aa = cur.cycle.antiAndrogen ?? (isE ? 'spiro' : 'none');

  let dosesLeft = cur.cycle.dosesLeft ?? 14;
  let usedSpare = false;
  if (dosesLeft > 0) {
    dosesLeft -= 1;
  } else {
    // Auto-pull a pharmacy refill if the player has one in inventory, else let them use an emergency spare cleanly.
    const refillId = isE ? 'med.estradiol' : 'med.testosterone';
    if (game.has(who, refillId) > 0) {
      game.give(who, refillId, -1);
      dosesLeft = (spec.id === 'injections' ? 12 : 30) - 1;
    } else {
      usedSpare = true;
    }
  }

  const dosesLogged = (cur.cycle.dosesLogged ?? 0) + 1;
  const milestones = [...(cur.cycle.milestones ?? [])];
  const unlock = (id: string, memory: string) => {
    if (!milestones.includes(id)) {
      milestones.push(id);
      if (game.char(who).isPlayer) game.remember(who, [], memory, { kind: 'health', salience: 5 });
    }
  };
  unlock('first-dose', `Logged my first ${label} dose (${spec.label}). A quiet, grounding milestone.`);
  const weekThreshold = spec.id === 'injections' ? 2 : spec.id === 'patches' ? 3 : 7;
  if (dosesLogged >= weekThreshold) {
    unlock('steady-week', `Kept a steady ${label} rhythm for a week — feeling calmer and more at home in myself.`);
  }
  if (dosesLogged >= weekThreshold * 2) {
    unlock('steady-month', `Sustained ${label} balance has settled into an effortless daily rhythm.`);
  }

  // Realistic pharmacokinetic boost onto route curve
  let e2 = cur.cycle.estradiolPgMl ?? (isE ? 130 : 32);
  let t = cur.cycle.testosteroneNgDl ?? (isE ? 35 : 540);
  if (isE) {
    e2 = clampRange(Math.round(e2 * 0.25 + spec.e2Peak * 0.75), 85, 295);
    const tTarget = aa === 'cypro' ? 18 : aa === 'spiro' ? 28 : aa === 'bica' ? 36 : spec.id === 'injections' || spec.id === 'patches' ? 34 : 58;
    t = clampRange(Math.round(t * 0.55 + tTarget * 0.45), 12, 160);
  } else {
    t = clampRange(Math.round(t * 0.25 + spec.tPeak * 0.75), 360, 880);
    e2 = clampRange(Math.round(e2 * 0.6 + 34 * 0.4), 18, 60);
  }

  const nextH: HormoneState = {
    ...cur.hormones,
    serotonin: clamp(cur.hormones.serotonin + 6),
    cortisol: clamp(cur.hormones.cortisol - 5),
    melatonin: clamp(cur.hormones.melatonin + (isE && cur.cycle.progesterone ? 4 : 0)),
  };
  const nextCycle: CycleState = {
    ...cur.cycle,
    route: spec.id,
    antiAndrogen: isE ? aa : 'none',
    lastDoseAt: game.world.time,
    dosesLeft,
    dosesLogged,
    milestones,
    estradiolPgMl: e2,
    testosteroneNgDl: t,
  };
  game.emit('vitals.update', { who, vitals: { ...cur, hormones: nextH, cycle: nextCycle } as unknown as Json });
  if (game.content.conditions.has('hormone-harmony')) {
    game.addCondition(who, 'hormone-harmony', Math.min(24, Math.max(8, Math.round(spec.intervalHours / 2))));
  }
  game.advance(2);

  const verb =
    spec.id === 'pills'
      ? 'dissolve your estradiol tablet under your tongue'
      : spec.id === 'gel'
        ? `apply your daily ${isE ? 'estradiol' : 'testosterone'} gel`
        : spec.id === 'patches'
          ? `apply a fresh ${isE ? 'estradiol' : 'testosterone'} patch`
          : `do your weekly ${isE ? 'estradiol' : 'testosterone'} injection`;
  const adjunct =
    isE && aa !== 'none'
      ? ` along with ${ANTI_ANDROGEN_OPTIONS.find((a) => a.id === aa)?.label}${cur.cycle.progesterone ? ' and progesterone' : ''}`
      : isE && cur.cycle.progesterone
        ? ' along with progesterone'
        : '';
  const refillNote = usedSpare
    ? ' (Used your emergency spare — pick up a refill at the pharmacy soon!)'
    : dosesLeft <= 3
      ? ` (${dosesLeft} doses left — refill at the pharmacy soon.)`
      : '';
  game.narrate(`You ${verb}${adjunct}. Hormone levels feel steady and aligned.${refillNote}`, 'good');
  return { ok: true, message: `Logged ${label} (${spec.short}) · E2 ${e2} pg/mL, T ${t} ng/dL.${refillNote}` };
}

export function refillHrtFromBag(game: Game, who: Id): { ok: boolean; message: string } {
  const cur = vitalsOf(game, who);
  if (cur.cycle.mode !== 'estrogen-hrt' && cur.cycle.mode !== 'testosterone-hrt') {
    return { ok: false, message: 'Enable HRT tracking first.' };
  }
  const isE = cur.cycle.mode === 'estrogen-hrt';
  const spec = hrtRouteSpec(cur.cycle.route ?? (isE ? 'pills' : 'injections'));
  const itemId = isE ? 'med.estradiol' : 'med.testosterone';
  if (game.has(who, itemId) <= 0) {
    return { ok: false, message: `Buy a ${isE ? 'Estradiol Refill' : 'Testosterone Refill'} at the pharmacy first.` };
  }
  const addDoses = spec.id === 'injections' ? 12 : 30;
  game.give(who, itemId, -1);
  const nextCycle: CycleState = { ...cur.cycle, dosesLeft: (cur.cycle.dosesLeft ?? 0) + addDoses };
  game.emit('vitals.update', { who, vitals: { ...cur, cycle: nextCycle } as unknown as Json });
  const msg = `Unpacked pharmacy refill (+${addDoses} doses, now ${nextCycle.dosesLeft} on hand).`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

// ---- Diabetes Care Actions ---------------------------------------------------------------------

export function setDiabetesMode(
  game: Game,
  who: Id,
  mode: DiabetesMode,
  opts?: { unit?: GlucoseUnit; cgmWorn?: boolean },
): { ok: boolean; message: string } {
  const cur = vitalsOf(game, who);
  const unit = opts?.unit ?? cur.diabetes.unit ?? 'mgdl';
  const next: DiabetesState = { ...cur.diabetes, mode, unit };
  if (mode === 'none') {
    next.glucoseMgDl = 96;
    next.prevGlucoseMgDl = 96;
    next.insulinOnBoard = 0;
    next.cgmWorn = false;
  } else if (mode === 'type1') {
    if (cur.diabetes.mode !== 'type1') {
      next.glucoseMgDl = 114;
      next.prevGlucoseMgDl = 114;
      next.cgmWorn = opts?.cgmWorn ?? true;
      next.insulinDoses = Math.max(next.insulinDoses, 10);
      next.glucoseTabs = Math.max(next.glucoseTabs, 6);
      next.samples = [114];
    } else if (opts?.cgmWorn !== undefined) {
      next.cgmWorn = opts.cgmWorn;
    }
  } else {
    if (cur.diabetes.mode !== 'type2') {
      next.glucoseMgDl = 126;
      next.prevGlucoseMgDl = 126;
      next.cgmWorn = opts?.cgmWorn ?? true;
      next.metforminTabs = Math.max(next.metforminTabs, 14);
      next.glucoseTabs = Math.max(next.glucoseTabs, 4);
      next.insulinDoses = Math.max(next.insulinDoses, 4);
      next.samples = [126];
    } else if (opts?.cgmWorn !== undefined) {
      next.cgmWorn = opts.cgmWorn;
    }
  }
  const nextH: HormoneState = { ...cur.hormones, bloodSugar: mode === 'none' ? 74 : stabilityFromGlucose(next.glucoseMgDl) };
  game.emit('vitals.update', { who, vitals: { ...cur, hormones: nextH, diabetes: next } as unknown as Json });
  syncDiabetesConditions(game, who, next);
  const label = mode === 'type1' ? 'Type 1 Diabetes' : mode === 'type2' ? 'Type 2 Diabetes' : 'Non-diabetic';
  return { ok: true, message: `Metabolic profile set to ${label}.` };
}

export function setGlucoseUnit(game: Game, who: Id, unit: GlucoseUnit): void {
  const cur = vitalsOf(game, who);
  game.emit('vitals.update', { who, vitals: { ...cur, diabetes: { ...cur.diabetes, unit } } as unknown as Json });
}

export function toggleCgm(game: Game, who: Id, worn: boolean): { ok: boolean; message: string } {
  const cur = vitalsOf(game, who);
  if (worn && !cur.diabetes.cgmWorn && game.has(who, 'med.cgm-sensor') > 0) {
    game.give(who, 'med.cgm-sensor', -1);
  }
  const next: DiabetesState = { ...cur.diabetes, cgmWorn: worn };
  game.emit('vitals.update', { who, vitals: { ...cur, diabetes: next } as unknown as Json });
  return {
    ok: true,
    message: worn ? 'CGM sensor active — live glucose & trend shown in your HUD.' : 'CGM sensor removed (manual fingerstick mode).',
  };
}

export function takeRapidInsulin(game: Game, who: Id, units = 3): { ok: boolean; message: string } {
  const cur = vitalsOf(game, who);
  if (cur.diabetes.mode === 'none') return { ok: false, message: 'Insulin dosing is only active when Diabetes tracking is enabled.' };
  const d = { ...cur.diabetes };
  if (d.glucoseMgDl < 88) {
    return { ok: false, message: `Blood glucose is already ${formatGlucose(d.glucoseMgDl, d.unit)} — skip insulin right now to avoid a low.` };
  }
  let refillNote = '';
  if (d.insulinDoses > 0) {
    d.insulinDoses -= 1;
  } else if (game.has(who, 'med.insulin-pen') > 0) {
    game.give(who, 'med.insulin-pen', -1);
    d.insulinDoses = 9;
  } else {
    refillNote = ' (Used a spare pen — pick up an Insulin Pen at the pharmacy soon.)';
  }
  const prev = d.glucoseMgDl;
  d.insulinOnBoard = clampRange(d.insulinOnBoard + units, 0, 8);
  // Immediate initial onset drop so feedback feels responsive, remainder acts gently over next 2-3h
  d.glucoseMgDl = clampRange(d.glucoseMgDl - Math.round(units * 9), 64, 310);
  d.prevGlucoseMgDl = prev;
  const nextH: HormoneState = { ...cur.hormones, bloodSugar: stabilityFromGlucose(d.glucoseMgDl) };
  game.emit('vitals.update', { who, vitals: { ...cur, hormones: nextH, diabetes: d } as unknown as Json });
  syncDiabetesConditions(game, who, d);
  game.advance(2);
  const msg = `Dosed rapid-acting insulin (${units}u). Glucose easing toward ${formatGlucose(d.glucoseMgDl, d.unit)}.${refillNote}`;
  game.narrate(msg, 'info');
  return { ok: true, message: msg };
}

export function takeDailyDiabetesMed(game: Game, who: Id): { ok: boolean; message: string } {
  const cur = vitalsOf(game, who);
  if (cur.diabetes.mode === 'none') return { ok: false, message: 'Diabetes tracking is not enabled.' };
  const d = { ...cur.diabetes };
  const isT1 = d.mode === 'type1';
  let refillNote = '';
  if (isT1) {
    if (d.insulinDoses > 0) d.insulinDoses -= 1;
    else if (game.has(who, 'med.insulin-pen') > 0) {
      game.give(who, 'med.insulin-pen', -1);
      d.insulinDoses = 9;
    } else refillNote = ' (Refill your Insulin Pen at the pharmacy soon.)';
  } else {
    if (d.metforminTabs > 0) d.metforminTabs -= 1;
    else if (game.has(who, 'med.metformin') > 0) {
      game.give(who, 'med.metformin', -1);
      d.metforminTabs = 29;
    } else refillNote = ' (Refill Metformin at the pharmacy soon.)';
  }
  d.lastDailyMedAt = game.world.time;
  if (d.glucoseMgDl > 165) {
    d.prevGlucoseMgDl = d.glucoseMgDl;
    d.glucoseMgDl = clampRange(d.glucoseMgDl - 16, 85, 300);
  }
  const nextH: HormoneState = { ...cur.hormones, bloodSugar: stabilityFromGlucose(d.glucoseMgDl) };
  game.emit('vitals.update', { who, vitals: { ...cur, hormones: nextH, diabetes: d } as unknown as Json });
  syncDiabetesConditions(game, who, d);
  game.advance(2);
  const medName = isT1 ? 'daily basal insulin' : 'daily Metformin';
  const msg = `Took your ${medName}. Background glucose curve stays smooth for 24h.${refillNote}`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

export function takeGlucoseTab(game: Game, who: Id): { ok: boolean; message: string } {
  const cur = vitalsOf(game, who);
  const d = { ...cur.diabetes };
  let refillNote = '';
  if (d.glucoseTabs > 0) {
    d.glucoseTabs -= 1;
  } else if (game.has(who, 'med.glucose-tabs') > 0) {
    game.give(who, 'med.glucose-tabs', -1);
    d.glucoseTabs = 9;
  } else {
    refillNote = ' (Grab a fresh pack of Glucose Tablets at the pharmacy soon.)';
  }
  const prev = d.glucoseMgDl;
  d.glucoseMgDl = clampRange(d.glucoseMgDl + 38, 60, 310);
  d.prevGlucoseMgDl = prev;
  const nextH: HormoneState = {
    ...cur.hormones,
    bloodSugar: d.mode !== 'none' ? stabilityFromGlucose(d.glucoseMgDl) : clamp(cur.hormones.bloodSugar + 14),
    cortisol: clamp(cur.hormones.cortisol - 4),
  };
  game.emit('vitals.update', { who, vitals: { ...cur, hormones: nextH, diabetes: d } as unknown as Json });
  syncDiabetesConditions(game, who, d);
  game.addStats(who, { 'need.energy': 5 });
  game.advance(2);
  const msg = `Chewed fast-acting glucose tablets — blood sugar bounced up to ${formatGlucose(d.glucoseMgDl, d.unit)}.${refillNote}`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

export function refillDiabetesSuppliesFromBag(game: Game, who: Id): { ok: boolean; message: string } {
  const cur = vitalsOf(game, who);
  const d = { ...cur.diabetes };
  const added: string[] = [];
  const ins = game.has(who, 'med.insulin-pen');
  if (ins > 0) {
    game.give(who, 'med.insulin-pen', -ins);
    d.insulinDoses += ins * 10;
    added.push(`+${ins * 10} insulin doses`);
  }
  const tabs = game.has(who, 'med.glucose-tabs');
  if (tabs > 0) {
    game.give(who, 'med.glucose-tabs', -tabs);
    d.glucoseTabs += tabs * 10;
    added.push(`+${tabs * 10} glucose tabs`);
  }
  const met = game.has(who, 'med.metformin');
  if (met > 0) {
    game.give(who, 'med.metformin', -met);
    d.metforminTabs += met * 30;
    added.push(`+${met * 30} Metformin`);
  }
  const cgm = game.has(who, 'med.cgm-sensor');
  if (cgm > 0) {
    game.give(who, 'med.cgm-sensor', -1);
    d.cgmWorn = true;
    added.push('CGM sensor applied');
  }
  if (!added.length) return { ok: false, message: 'No diabetes supplies in your bag — pick them up at the pharmacy.' };
  game.emit('vitals.update', { who, vitals: { ...cur, diabetes: d } as unknown as Json });
  const msg = `Restocked medical kit: ${added.join(', ')}.`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

/** GP Clinic bloodwork panel — checks live Estradiol/Testosterone and/or Glucose/A1C with affirming notes. */
export function runClinicBloodwork(game: Game, who: Id): { ok: boolean; summary: string } {
  const cur = vitalsOf(game, who);
  const rep = vitalsReport(game, who);
  const parts: string[] = [];
  const nextCycle: CycleState = { ...cur.cycle, lastLabAt: game.world.time };

  if (cur.cycle.mode === 'estrogen-hrt' || cur.cycle.mode === 'testosterone-hrt') {
    const e2 = rep.cycle.estradiolPgMl ?? 140;
    const t = rep.cycle.testosteroneNgDl ?? 30;
    const okRange = rep.cycle.inTargetRange;
    parts.push(`E2 ${e2} pg/mL · T ${t} ng/dL (${okRange ? 'right in target range' : 'adjusting — keep steady dosing'})`);
    const ms = [...(nextCycle.milestones ?? [])];
    if (!ms.includes('first-labs')) ms.push('first-labs');
    nextCycle.milestones = ms;
  } else if (cur.cycle.mode === 'natural') {
    parts.push(`E2 ${rep.cycle.estradiolPgMl ?? 110} pg/mL · T ${rep.cycle.testosteroneNgDl ?? 32} ng/dL (${rep.cycle.phase} phase)`);
  }

  if (cur.diabetes.mode !== 'none') {
    parts.push(`Glucose ${rep.diabetes.formatted}, Est. A1C ${rep.diabetes.estimatedA1c}%, Time in Range ${rep.diabetes.timeInRangePct}%`);
  } else {
    parts.push(`Blood glucose ${rep.diabetes.formatted} (healthy baseline)`);
  }
  parts.push(`Vit D ${Math.round(cur.nutrients.vitD)}%, Iron/B12 ${Math.round(cur.nutrients.ironB12)}%`);

  const summary = `GP Lab Panel: ${parts.join(' · ')}.`;
  nextCycle.lastLabSummary = summary;
  game.emit('vitals.update', { who, vitals: { ...cur, cycle: nextCycle } as unknown as Json });
  if (game.char(who).isPlayer) {
    game.remember(who, [], summary, { kind: 'health', salience: 5 });
    game.narrate(`The doctor reviews your lab panel with you: ${parts.join(' — ')}.`, 'good');
  }
  return { ok: true, summary };
}

/** Drink a fresh glass of water (2 min, +24 Hydration; gently helps flush high blood sugar). */
export function drinkWater(game: Game, who: Id): { ok: boolean; message: string } {
  game.advance(2);
  const cur = vitalsOf(game, who);
  if (cur.diabetes.mode !== 'none' && cur.diabetes.glucoseMgDl > 175) {
    const nextD: DiabetesState = {
      ...cur.diabetes,
      prevGlucoseMgDl: cur.diabetes.glucoseMgDl,
      glucoseMgDl: clampRange(cur.diabetes.glucoseMgDl - 12, 75, 310),
    };
    game.emit('vitals.update', {
      who,
      vitals: { ...cur, hormones: { ...cur.hormones, bloodSugar: stabilityFromGlucose(nextD.glucoseMgDl) }, diabetes: nextD } as unknown as Json,
    });
    syncDiabetesConditions(game, who, nextD);
  }
  recordMeal(game, who, {}, 'drink');
  absorbNutrients(game, who, { hydration: 24 }, { carbsGrams: 0 });
  game.addStats(who, { 'need.energy': 2 });
  game.narrate('You drink a tall glass of cool water. Refreshing.', 'info');
  return { ok: true, message: 'Drank a glass of water (+24 Hydration).' };
}

/** Take a pharmacy supplement from inventory (2 min). */
export function takeSupplement(game: Game, who: Id, itemId: Id): { ok: boolean; message: string } {
  if (game.has(who, itemId) <= 0) return { ok: false, message: 'You do not have that supplement.' };
  const item = game.content.items.get(itemId);
  if (!item || !item.tags.includes('supplement')) return { ok: false, message: 'Not a supplement.' };
  game.give(who, itemId, -1);
  game.advance(2);
  const prof = itemNutrients(itemId, item);
  absorbNutrients(game, who, prof, { carbsGrams: 0 });
  game.narrate(`You take ${item.label.toLowerCase()} with water.`, 'good');
  return { ok: true, message: `Took ${item.label}.` };
}

/** Trigger an upset stomach condition when someone eats spoiled food (if `health.spoilage` is enabled). */
export function triggerSpoiledFoodReaction(game: Game, who: Id, itemLabel: string): void {
  if (game.option<boolean>('health.spoilage') === false) return;
  if (game.content.conditions.has('upset-stomach')) {
    game.addCondition(who, 'upset-stomach', 6);
  }
  const cur = vitalsOf(game, who);
  game.emit('vitals.update', {
    who,
    vitals: {
      ...cur,
      hormones: { ...cur.hormones, cortisol: clamp(cur.hormones.cortisol + 14), bloodSugar: clamp(cur.hormones.bloodSugar - 12) },
    } as unknown as Json,
  });
  game.addStats(who, { 'need.energy': -10, 'need.fun': -8 });
  game.narrate(`Ugh — that ${itemLabel.toLowerCase()} had turned! Your stomach knots up.`, 'bad');
}

export function registerFoodHealthSystem(api: ModApi): void {
  api.worldOption({
    id: 'health.spoilage',
    label: 'Food spoilage',
    type: 'boolean',
    default: true,
    description: 'Perishables and leftovers age over time (faster in bags, slower in Fridge, paused in Freezer).',
  });

  api.condition({
    id: 'well-nourished',
    label: 'Well-nourished',
    description: 'Balanced protein, fiber, vitamins, and hydration keep you steady.',
    tone: 'good',
    category: 'physical',
    mood: 5,
    gains: { 'attribute.vitality': 1.12, 'skill.fitness': 1.1 },
    remedyHint: 'Sustained by varied meals with protein, produce, and hydration.',
  });
  api.condition({
    id: 'immune-boost',
    label: 'Immune boost',
    description: 'Strong Vitamin C and Vitamin D levels shield you from bugs going around.',
    tone: 'good',
    category: 'physical',
    mood: 2,
    remedyHint: 'Sustained by produce, daylight outdoors, salmon/eggs, or vitamins.',
  });
  api.condition({
    id: 'upset-stomach',
    label: 'Upset stomach',
    description: 'Something you ate was past its best. Rest and drink water.',
    tone: 'bad',
    category: 'physical',
    mood: -10,
    drains: { 'need.energy': 1.2 },
    remedyHint: 'Drink water, rest, and toss spoiled food from your fridge or bag.',
  });
  api.condition({
    id: 'hormone-harmony',
    label: 'Hormone harmony',
    description: 'Steady hormone levels leave you feeling grounded, comfortable, and aligned.',
    tone: 'good',
    category: 'physical',
    mood: 3,
    remedyHint: 'Sustained by keeping up with your HRT schedule.',
  });
  api.condition({
    id: 'low-blood-sugar',
    label: 'Low blood sugar',
    description: 'Shaky and light-headed from a glucose dip. Fast carbs will bring you right back up.',
    tone: 'bad',
    category: 'physical',
    mood: -6,
    drains: { 'need.energy': 1.15 },
    remedyHint: 'Take a Glucose Tablet in Health → Diabetes, or eat fruit or a sweet snack.',
  });
  api.condition({
    id: 'high-blood-sugar',
    label: 'High blood sugar',
    description: 'Thirsty and sluggish from elevated glucose. Hydration, movement, or insulin helps.',
    tone: 'bad',
    category: 'physical',
    mood: -5,
    drains: { 'need.energy': 1.1 },
    remedyHint: 'Dose rapid insulin in Health → Diabetes, drink water, or take a gentle walk.',
  });

  // Pharmacy supplements
  api.item({
    id: 'supp.multivitamin',
    label: 'Daily Multivitamin',
    price: 8.5,
    size: 'tiny',
    weightKg: 0.12,
    tags: ['supplement', 'sold:pharmacy'],
    description: 'Covers Vitamin C, Vitamin D, and Iron/B12 gaps on busy weeks.',
  });
  api.item({
    id: 'supp.vitamin-d',
    label: 'Vitamin D3 Drops',
    price: 6.0,
    size: 'tiny',
    weightKg: 0.1,
    tags: ['supplement', 'sold:pharmacy'],
    description: 'Sunshine in a bottle — boosts Vitamin D and immune resilience during overcast stretches.',
  });
  api.item({
    id: 'supp.iron-b12',
    label: 'Iron + B12 Tablets',
    price: 6.5,
    size: 'tiny',
    weightKg: 0.1,
    tags: ['supplement', 'sold:pharmacy'],
    description: 'Supports steady energy, red blood cells, and iron levels.',
  });
  api.item({
    id: 'supp.electrolytes',
    label: 'Electrolyte Sachets',
    price: 4.5,
    size: 'tiny',
    weightKg: 0.12,
    tags: ['supplement', 'sold:pharmacy'],
    description: 'Rapid rehydration and Vitamin C after workouts, hot days, or late nights.',
  });

  // Pharmacy HRT & Diabetes supplies
  api.item({
    id: 'med.estradiol',
    label: 'Estradiol Refill (30 doses)',
    price: 14.0,
    size: 'tiny',
    weightKg: 0.1,
    tags: ['medicine', 'hrt', 'sold:pharmacy'],
    description: 'Prescription refill for Estradiol HRT (pills, patches, gel, or injectable supply).',
  });
  api.item({
    id: 'med.testosterone',
    label: 'Testosterone Refill (30 doses)',
    price: 18.0,
    size: 'tiny',
    weightKg: 0.12,
    tags: ['medicine', 'hrt', 'sold:pharmacy'],
    description: 'Prescription refill for Testosterone HRT (gel, patches, or injectable supply).',
  });
  api.item({
    id: 'med.insulin-pen',
    label: 'Insulin Pen (10 doses)',
    price: 12.0,
    size: 'tiny',
    weightKg: 0.12,
    tags: ['medicine', 'diabetes', 'sold:pharmacy'],
    description: 'Rapid and basal insulin pen refill for managing blood glucose smoothly.',
  });
  api.item({
    id: 'med.glucose-tabs',
    label: 'Glucose Tablets (10 pack)',
    price: 4.0,
    size: 'tiny',
    weightKg: 0.1,
    tags: ['medicine', 'diabetes', 'sold:pharmacy'],
    description: 'Fast-acting chewable dextrose tablets for quick recovery from low blood sugar.',
  });
  api.item({
    id: 'med.metformin',
    label: 'Metformin (30 tablets)',
    price: 8.0,
    size: 'tiny',
    weightKg: 0.1,
    tags: ['medicine', 'diabetes', 'sold:pharmacy'],
    description: 'Daily insulin-sensitizing tablets that smooth out post-meal glucose spikes.',
  });
  api.item({
    id: 'med.cgm-sensor',
    label: 'CGM Glucose Sensor (14 days)',
    price: 28.0,
    size: 'tiny',
    weightKg: 0.08,
    tags: ['medicine', 'diabetes', 'sold:pharmacy'],
    description: 'Continuous glucose monitor sensor for live blood sugar readings & trend arrows in your HUD.',
  });

  api.event<{ who: Id; vitals: Json }>({
    id: 'vitals.update',
    noise: true,
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.vitals = structuredClone(d.vitals);
    },
    describe: () => null,
  });

  api.event<{ container: string; item: Id; freshness: number | null }>({
    id: 'food.freshness.set',
    reduce(world, d) {
      const all = { ...((world.flags.foodFreshness as Record<string, Record<string, number>> | undefined) ?? {}) };
      const box = boxOf(world, d.container);
      const byC = { ...(all[box] ?? {}) };
      if (d.freshness === null) delete byC[d.item];
      else byC[d.item] = Math.max(0, Math.min(100, Math.round(d.freshness * 10) / 10));
      if (Object.keys(byC).length) all[box] = byC;
      else delete all[box];
      world.flags.foodFreshness = all;
    },
    describe: () => null,
  });

  api.event<{ updates: Record<string, Record<string, number>> }>({
    id: 'food.freshness.tick',
    reduce(world, d) {
      world.flags.foodFreshness = structuredClone(d.updates);
    },
    describe: () => null,
  });

  // Preserve freshness cleanly when transferring food between Pockets <-> Fridge <-> Freezer <-> Pantry
  api.on('storage.transfer', (ev, game) => {
    const from = ev.data.from as string | undefined;
    const to = ev.data.to as string | undefined;
    const item = ev.data.item as Id | undefined;
    if (!from || !to || !item || !isPerishableItem(item)) return;
    const srcFresh = freshnessOf(game, from, item).freshness;
    const dstMap = freshnessMap(game)[boxOf(game.world, to)];
    const nextFresh = dstMap?.[item] !== undefined ? Math.round((dstMap[item]! + srcFresh) / 2) : srcFresh;
    game.emit('food.freshness.set', { container: to, item, freshness: nextFresh });
  });

  // Hourly food spoilage decay across player pockets + home containers + vehicles
  api.system({
    id: 'core-life.spoilage',
    every: 60,
    run(game) {
      if (game.option<boolean>('health.spoilage') === false) return;
      const prev = freshnessMap(game);
      const next: Record<string, Record<string, number>> = {};
      const containerSources: [string, Record<string, number>][] = [];
      for (const who of playerIds(game.world)) {
        const box = boxOf(game.world, 'person', who);
        if (!isAway(game.world, who)) containerSources.push([box, game.char(who).inventory]);
        else if (prev[box]) next[box] = prev[box];
      }
      const allC = (game.world.flags.containers as Record<string, Record<string, number>> | undefined) ?? {};
      for (const [cid, contents] of Object.entries(allC)) {
        containerSources.push([cid, contents]);
      }

      let changed = false;
      for (const [cid, contents] of containerSources) {
        const outByC: Record<string, number> = {};
        for (const [itemId, qty] of Object.entries(contents)) {
          if (qty <= 0) continue;
          const spec = foodShelfLife(itemId);
          if (!spec) continue;
          const curVal = prev[cid]?.[itemId] ?? 100;
          const totalH = shelfHoursForContainer(spec, cid);
          const step = 100 / totalH;
          const updated = Math.max(0, Math.round((curVal - step) * 10) / 10);
          outByC[itemId] = updated;
          if (updated !== curVal || prev[cid]?.[itemId] === undefined) changed = true;
        }
        if (Object.keys(outByC).length) next[cid] = outByC;
        else if (prev[cid]) changed = true;
      }

      if (changed) game.emit('food.freshness.tick', { updates: next });
    },
  });

  // Hourly physiology, vitamin decay, sunlight synthesis, hormone dynamics, HRT curves, and Diabetes glucose dynamics
  api.system({
    id: 'core-life.vitals',
    each: 'player',
    every: 60,
    run(game) {
      const me = game.player;
      if (game.hasCondition(me.id, COLD_SLEEP)) return;
      const cur = vitalsOf(game, me.id);
      const place = game.world.places[me.location];
      const hour = minuteOfDay(game.world.time) / 60;
      const weather = (weatherOver(game.world) as { id?: string } | undefined)?.id ?? 'clear';
      const isOutdoors = place?.viewpoint === 'exterior' || place?.tags.includes('park') || place?.tags.includes('outdoor');
      const isDaylight = hour >= 7 && hour <= 18;
      const sunnyMult = weather === 'clear' || weather === 'sunny' || weather === 'hot' ? 1 : weather === 'cloudy' ? 0.5 : 0.2;

      const foodNeed = game.stat(me.id, 'need.food');
      const energyNeed = game.stat(me.id, 'need.energy');
      const funNeed = game.stat(me.id, 'need.fun');
      const socialNeed = game.stat(me.id, 'need.social');

      // 1. Cycle & HRT pharmacokinetic evolution
      const cycle: CycleState = { ...cur.cycle };
      if (cycle.mode === 'natural') {
        if (minuteOfDay(game.world.time) === 0 && dayOf(game.world.time) > 0) {
          cycle.cycleDay = (cycle.cycleDay % 28) + 1;
        }
        const nat = naturalHormoneTargets(cycle.cycleDay);
        cycle.estradiolPgMl = Math.round((cycle.estradiolPgMl ?? nat.e2) * 0.75 + nat.e2 * 0.25);
        cycle.testosteroneNgDl = Math.round((cycle.testosteroneNgDl ?? nat.t) * 0.75 + nat.t * 0.25);
      } else if (cycle.mode === 'estrogen-hrt' || cycle.mode === 'testosterone-hrt') {
        const isE = cycle.mode === 'estrogen-hrt';
        const spec = hrtRouteSpec(cycle.route ?? (isE ? 'pills' : 'injections'));
        const hoursSince = cycle.lastDoseAt !== undefined ? Math.max(0, (game.world.time - cycle.lastDoseAt) / 60) : spec.intervalHours;
        const frac = Math.min(2, hoursSince / spec.intervalHours);
        if (isE) {
          const targetE2 = frac <= 1 ? spec.e2Peak - (spec.e2Peak - spec.e2Trough) * frac : Math.max(42, spec.e2Trough - (frac - 1) * 58);
          const aa = cycle.antiAndrogen ?? 'spiro';
          const baseT = aa === 'cypro' ? 18 : aa === 'spiro' ? 28 : aa === 'bica' ? 36 : spec.id === 'injections' || spec.id === 'patches' ? 35 : 65;
          const targetT = frac <= 1.25 ? baseT : Math.min(240, baseT + (frac - 1.25) * 95);
          cycle.estradiolPgMl = Math.round((cycle.estradiolPgMl ?? targetE2) * 0.7 + targetE2 * 0.3);
          cycle.testosteroneNgDl = Math.round((cycle.testosteroneNgDl ?? targetT) * 0.75 + targetT * 0.25);
        } else {
          const targetT = frac <= 1 ? spec.tPeak - (spec.tPeak - spec.tTrough) * frac : Math.max(180, spec.tTrough - (frac - 1) * 210);
          cycle.testosteroneNgDl = Math.round((cycle.testosteroneNgDl ?? targetT) * 0.7 + targetT * 0.3);
          cycle.estradiolPgMl = Math.round((cycle.estradiolPgMl ?? 34) * 0.8 + 34 * 0.2);
        }
      }

      const menstrualIronExtra = cycle.mode === 'natural' && cycle.cycleDay <= 5 ? 0.8 : 0;
      const spiroHydrationExtra = cycle.mode === 'estrogen-hrt' && cycle.antiAndrogen === 'spiro' ? 0.5 : 0;

      const nextN: NutrientProfile = {
        protein: clamp(cur.nutrients.protein - 1.6),
        fiber: clamp(cur.nutrients.fiber - 1.5),
        vitC: clamp(cur.nutrients.vitC - 1.4),
        vitD: clamp(cur.nutrients.vitD - 0.9 + (isOutdoors && isDaylight ? 5 * sunnyMult : 0)),
        ironB12: clamp(cur.nutrients.ironB12 - (1.1 + menstrualIronExtra)),
        hydration: clamp(cur.nutrients.hydration - (2.6 + spiroHydrationExtra)),
      };

      // 2. Diabetes & blood glucose hourly dynamics
      const d: DiabetesState = { ...cur.diabetes, samples: [...cur.diabetes.samples] };
      const prevMg = d.glucoseMgDl;
      const activeExercise = game.hasCondition(me.id, 'endorphins');
      if (d.mode === 'none') {
        const targetMg = clampRange(78 + foodNeed * 0.34, 80, 114);
        d.glucoseMgDl = clampRange(d.glucoseMgDl + (targetMg - d.glucoseMgDl) * 0.35, 76, 134);
      } else {
        const dailyActive = d.lastDailyMedAt !== undefined && game.world.time - d.lastDailyMedAt < 24 * 60;
        let delta = 0;
        if (d.insulinOnBoard > 0) {
          const burn = Math.min(d.insulinOnBoard, 1.15);
          d.insulinOnBoard = clampRange(d.insulinOnBoard - burn, 0, 8);
          delta -= burn * 19;
        }
        if (activeExercise) delta -= 10;
        if (d.mode === 'type1') {
          // Without basal insulin, liver glycogen drifts glucose slightly upward; low food drifts down
          delta += dailyActive ? (foodNeed < 25 ? -9 : -2) : 9;
        } else {
          // Type 2: drifts gradually back toward baseline (stronger smoothing with Metformin)
          const baseline = dailyActive ? 112 : 142;
          delta += (baseline - d.glucoseMgDl) * (dailyActive ? 0.22 : 0.12);
          if (foodNeed < 25) delta -= 6;
        }
        d.glucoseMgDl = clampRange(d.glucoseMgDl + delta, 54, 310);
        if (d.glucoseMgDl > 210) {
          nextN.hydration = clamp(nextN.hydration - 1.4);
        }
        d.samples.push(Math.round(d.glucoseMgDl));
        if (d.samples.length > 48) d.samples = d.samples.slice(-48);
      }
      d.prevGlucoseMgDl = prevMg;

      // 3. Organic Hormone equilibrium curves
      const sleeping = me.activity?.action === 'core-life.sleep';
      const stressed = game.hasCondition(me.id, 'stressed') || energyNeed < 22 || game.hasCondition(me.id, 'flu');
      const caffeinated = game.hasCondition(me.id, 'caffeinated');
      const progNight = cycle.mode === 'estrogen-hrt' && !!cycle.progesterone;

      const targetCortisol = sleeping
        ? 16
        : stressed
          ? 76
          : Math.max(18, 48 - (funNeed - 50) * 0.35 - (energyNeed - 50) * 0.25 - (progNight ? 3 : 0));
      const isNightWindow = hour >= 21 || hour < 6;
      const targetMelatonin = isNightWindow ? (caffeinated ? 48 : Math.min(94, 84 + (progNight ? 6 : 0))) : hour >= 19 ? 46 : 16;
      const targetBloodSugar =
        d.mode !== 'none' ? stabilityFromGlucose(d.glucoseMgDl) : Math.max(18, Math.min(88, foodNeed * 0.72 + (nextN.protein + nextN.fiber) * 0.14));
      const hrtBonus = (cycle.mode === 'estrogen-hrt' || cycle.mode === 'testosterone-hrt') && cyclePhaseOf(game, cycle).inTargetRange ? 4 : 0;
      const targetSerotonin = Math.max(
        22,
        Math.min(
          94,
          (funNeed + socialNeed) * 0.35 + (isOutdoors && isDaylight ? 12 * sunnyMult : 0) + (activeExercise ? 14 : 0) + nextN.vitD * 0.12 + hrtBonus,
        ),
      );
      const targetImmunity = clamp(
        nextN.vitC * 0.25 + nextN.vitD * 0.22 + nextN.protein * 0.18 + nextN.ironB12 * 0.1 + energyNeed * 0.15 + (100 - targetCortisol) * 0.1,
      );

      const moveToward = (val: number, tgt: number, rate = 0.25) => clamp(val + (tgt - val) * rate);
      const nextH: HormoneState = {
        cortisol: moveToward(cur.hormones.cortisol, targetCortisol, 0.28),
        melatonin: moveToward(cur.hormones.melatonin, targetMelatonin, 0.38),
        bloodSugar: d.mode !== 'none' ? targetBloodSugar : moveToward(cur.hormones.bloodSugar, targetBloodSugar, 0.25),
        serotonin: moveToward(cur.hormones.serotonin, targetSerotonin, 0.24),
        immunity: moveToward(cur.hormones.immunity, targetImmunity, 0.22),
      };

      game.emit('vitals.update', { who: me.id, vitals: { nutrients: nextN, hormones: nextH, cycle, diabetes: d } as unknown as Json });
      syncDiabetesConditions(game, me.id, d);
    },
  });

  // Quick Drink Water action at home kitchen / bathroom sink
  api.action({
    id: 'core-life.drink-water',
    label: 'Drink a glass of water',
    category: 'Needs',
    priority: 62,
    note: '+24 Hydration',
    visible: (ctx) => owns(ctx.place, ctx.actor.id) && (ctx.place.tags.includes('kitchen') || ctx.place.tags.includes('shower')),
    minutes: 2,
    perform(ctx) {
      recordMeal(ctx.game, ctx.actor.id, {}, 'drink');
      absorbNutrients(ctx.game, ctx.actor.id, { hydration: 24 }, { carbsGrams: 0 });
      ctx.game.addStats(ctx.actor.id, { 'need.energy': 2 });
      ctx.game.narrate('You fill a tall glass of cool water at the tap and drink it down.', 'info');
    },
  });
}
