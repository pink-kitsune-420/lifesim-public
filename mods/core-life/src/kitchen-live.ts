// Hero live Kitchen & Food loop engine (`kitchen-live`).
// Drives openable Fridge/Larder shelves -> guided or improvised Prep -> Live Stove/Hearth
// -> Plate (Solo / Share x2 / Family Feast x4) -> Carry to Table & Animated Eating -> Share -> Sink.
// Models spice/doneness joy & fulfillment vs burnt/raw/unseasoned meals + raw food illness risk.
// Setting-free, zero cross-mod imports, sparse/pruned flags, and zero `game.rng` mutation.

import { ADULT_AGE, type Game, type Id, type ItemDef, type Json, type ModApi, type RecipeDef, type World } from '@lifesim/engine';
import { containerContents, homeContainerId, syncEncumbrance } from './carry';
import { buildSingleItemRecipe, dirtyDishesAt, executeCookRecipe, isReadyToEatItem, matchRecipeForIngredients, recipesOf } from './cooking';
import { freshnessOf, triggerSpoiledFoodReaction } from './food-health';
import { MONEY, pay } from './ledger';
import { diceFor } from './lines';
import { cancelLiveInteraction, liveInteractionOf, startLiveInteraction } from './live-interactions';
import { economyRealismOf } from './processes';
import { occupantProfileForCharacter } from './occupant-scale';
import { resolveWorldProfile } from './world-profile';

export const KITCHEN_LIVE_FLAG = 'kitchenLive';

export type KitchenStage = 'picker' | 'gather' | 'fridge' | 'prep' | 'stove' | 'plate' | 'eat' | 'sink';
export type CookingStyle = 'mise-en-place' | 'everyday' | 'sloppy';
export type MealQualityKind = 'raw' | 'burnt' | 'bland' | 'tasty' | 'spiced-feast';

export interface CookingStyleSuggestion {
  style: CookingStyle;
  label: string;
  reason: string;
}

export interface GatherTripStep {
  unitId: string;
  unitKind: FoodStorageKind;
  label: string;
  itemIds: Id[];
  isCold: boolean;
  done: boolean;
}

export interface MidCookDashState {
  active: boolean;
  itemLabel: string;
  fromStorage: 'fridge' | 'pantry';
  caption: string;
  dashesDone: number;
}
export type MealPortions = 1 | 2 | 4;
export type PrepMethod = 'cutting-board' | 'mixing-bowl' | 'sink-rinse' | 'cold-plate';
export type CookMethod = 'cold-plate' | 'skillet' | 'saucepan' | 'oven' | 'kettle' | 'microwave' | 'grill-hearth';
export type BurnerLevel = 'off' | 'low' | 'med' | 'high';
export type CookSensoryStage = 'cold' | 'warming' | 'cooking' | 'ready' | 'smoking' | 'scorched';
export type FoodStorageKind = 'fridge' | 'freezer' | 'pantry' | 'cupboard' | 'cellar' | 'larder' | 'pockets' | 'custom';
export type KitchenCookSlotId = 'skillet' | 'saucepan' | 'oven' | 'appliance';

export const FOOD_STORAGE_FLAG = 'foodStorageRegistry';
export const KITCHEN_COOK_SLOTS_FLAG = 'kitchenCookSlots';
export const KITCHEN_DISHWARE_FLAG = 'kitchenDishware';
export const CARRIED_PLATES_FLAG = 'carriedPlates';

export interface FoodStorageUnit {
  id: string;
  placeId: Id;
  roomId?: Id;
  kind: FoodStorageKind;
  label: string;
  containerId: string;
  isCold: boolean;
  defaultHome?: boolean;
}

export interface FoodStorageGroup {
  unit: FoodStorageUnit;
  items: FridgeShelfItem[];
}

export interface ActiveKitchenCookSlot {
  slotId: KitchenCookSlotId;
  placeId: Id;
  ownerId: Id;
  title: string;
  cookMethod: CookMethod;
  pickedItems: Id[];
  recipeId?: Id;
  portions: MealPortions;
  burnerLevel: BurnerLevel;
  heatPct: number;
  donenessPct: number;
  seasoningIds: Id[];
  qualityScore: number;
  ovenDoorOpen?: boolean;
  panScorched?: boolean;
  startedAt: number;
}

export type DishGrimeKind = 'dirty' | 'greasy' | 'burnt';
export type DishwashStepId = 'stack' | 'water-soap' | 'soak' | 'scrub' | 'rinse' | 'dry' | 'done';
export type SinkWashAction = 'stack' | 'water-soap' | 'soak' | 'scrub' | 'rinse' | 'put-away-dry' | 'dishwasher' | 'quick-wash';

export interface DirtyDishItem {
  id: string;
  label: string;
  grime: DishGrimeKind;
  soaked?: boolean;
  scrubbed?: boolean;
  rinsed?: boolean;
}

export interface SinkWashLiveState {
  step: DishwashStepId;
  waterFilled: boolean;
  soapAdded: boolean;
  activeDishIndex: number;
  washedCount: number;
  dishwasherAvailable: boolean;
  eraBasin: boolean;
}

export interface KitchenDishwareState {
  cleanPlates: number;
  dryingPlates: number;
  dirtyPlates: number;
  autoGrabPlate: boolean;
  dirtyQueue?: DirtyDishItem[];
  sparklingUntil?: number;
  dryingReadyAt?: number;
}

export interface CarriedPlateState {
  actorId: Id;
  originPlaceId: Id;
  meal: PlatedMealSummary;
  ateFromPan?: boolean;
  setDownAt?: { placeId: Id; surfaceLabel: string };
}

export interface KitchenSuggestion {
  id: string;
  label: string;
  kind: 'prep' | 'cook' | 'plate-cold';
  prepMethod?: PrepMethod;
  cookMethod?: CookMethod;
  primary?: boolean;
  reason: string;
}

export interface PrepMethodSpec {
  id: PrepMethod;
  label: string;
  actionLabel: string;
  verb: 'chop' | 'mix' | 'rinse' | 'plate-cold';
}

export interface CookMethodSpec {
  id: CookMethod;
  label: string;
  shortLabel: string;
  actions: readonly [string, string, string];
  heatRate: number;
  donenessRate: number;
  scorchRisk: boolean;
  eraAvailable: boolean;
}

export interface KitchenEraLabels {
  coldStorage: string;
  prep: string;
  stove: string;
  sink: string;
  plate: string;
  table: string;
}

export interface FridgeShelfItem {
  itemId: Id;
  label: string;
  qty: number;
  shelf: 'cold' | 'pantry' | 'pockets';
  freshnessState: string;
  readyToEat: boolean;
  colorHex: string;
  accentHex: string;
}

export interface PlatedMealSummary {
  title: string;
  foodGain: number;
  funGain: number;
  energyGain: number;
  score: number;
  tierLabel: string;
  qualityKind: MealQualityKind;
  rawRisk: boolean;
  portions: MealPortions;
  servingsLeft: number;
  bitesLeft: number;
  illnessTriggered?: boolean;
  sharedWith?: string[];
}

export interface KitchenLiveState {
  actorId: Id;
  placeId: Id;
  stage: KitchenStage;
  pickedItems: Id[];
  recipeId?: Id;
  recipeTitle?: string;
  selectedStorageId?: string;
  holdingCleanPlate?: boolean;
  cookingStyle?: CookingStyle;
  styleOverridden?: boolean;
  gatherSteps?: GatherTripStep[];
  gatherIndex?: number;
  gatherTargetPrepMethod?: PrepMethod;
  gatherTargetCookMethod?: CookMethod;
  miseEnPlaceReady?: boolean;
  fridgeLeftAjar?: boolean;
  counterMessLevel?: number;
  extraDirtyDishes?: number;
  midCookDash?: MidCookDashState;
  roleplayCaption?: string;
  sinkState?: SinkWashLiveState;
  portions: MealPortions;
  prepMethod?: PrepMethod;
  cookMethod?: CookMethod;
  burnerLevel?: BurnerLevel;
  prepProgressPct?: number;
  prepDone?: boolean;
  rinsed?: boolean;
  mixed?: boolean;
  ovenDoorOpen?: boolean;
  panScorched?: boolean;
  heatPct: number;
  donenessPct: number;
  chopsDone: number;
  seasoningIds: Id[];
  qualityScore: number;
  platedMeal?: PlatedMealSummary;
  startedAt: number;
}

const SHELF_PALETTE: readonly [string, string][] = [
  ['#ef4444', '#fca5a5'],
  ['#22c55e', '#86efac'],
  ['#f59e0b', '#fde68a'],
  ['#3b82f6', '#93c5fd'],
  ['#a855f7', '#d8b4fe'],
  ['#ec4899', '#f9a8d4'],
  ['#14b8a6', '#99f6e4'],
  ['#f97316', '#fdba74'],
];

const round1 = (n: number) => Math.round(n * 10) / 10;

function hashIndex(s: string, mod: number): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % mod;
}

export function kitchenItemColors(itemId: Id): { colorHex: string; accentHex: string } {
  const [colorHex, accentHex] = SHELF_PALETTE[hashIndex(itemId, SHELF_PALETTE.length)]!;
  return { colorHex, accentHex };
}

function kitchenMapOf(world: World): Record<Id, KitchenLiveState> {
  const raw = world.flags[KITCHEN_LIVE_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<Id, KitchenLiveState>;
}

/** Era-adapted labels for the live Kitchen & Food loop across all 13 built-in packs. */
export function kitchenEraLabelsOf(world: World): KitchenEraLabels {
  const kit = String(world.flags.worldKit ?? '');
  const era = resolveWorldProfile(world).eraFamily;
  if (kit === 'primitive' || era === 'medieval' || era === 'arcane') {
    return {
      coldStorage: 'Larder & Root Bin',
      prep: 'Chopping Block',
      stove: 'Hearth & Cauldron',
      sink: 'Washbasin',
      plate: 'Wooden Trencher',
      table: 'Trestle Table',
    };
  }
  if (era === 'industrial' || kit === 'steampunk' || kit === 'industrial') {
    return {
      coldStorage: 'Icebox & Pantry',
      prep: 'Butcher Block',
      stove: 'Cast-Iron Range',
      sink: 'Scullery Sink',
      plate: 'Ceramic Plate',
      table: 'Kitchen Table',
    };
  }
  if (era === 'scifi' || kit === 'station' || kit === 'sci-fi') {
    return {
      coldStorage: 'Cold-Locker & Ration Bay',
      prep: 'Prep Counter',
      stove: 'Induction Cooktop',
      sink: 'Hydro-Sink',
      plate: 'Thermal Tray',
      table: 'Mess Table',
    };
  }
  return {
    coldStorage: 'Fridge & Pantry',
    prep: 'Cutting Board',
    stove: 'Stove & Skillet',
    sink: 'Kitchen Sink',
    plate: 'Dinner Plate',
    table: 'Dining Table',
  };
}

/** Era-adapted optional prep methods across all 13 built-in packs. */
export function prepMethodsForWorld(world: World): PrepMethodSpec[] {
  const kit = String(world.flags.worldKit ?? '');
  const era = resolveWorldProfile(world).eraFamily;
  const labels = kitchenEraLabelsOf(world);
  const primitiveOrMedieval = kit === 'primitive' || era === 'medieval' || era === 'arcane';
  const scifi = era === 'scifi' || kit === 'station' || kit === 'sci-fi';
  return [
    { id: 'cutting-board', label: labels.prep, actionLabel: 'Chop', verb: 'chop' },
    { id: 'mixing-bowl', label: primitiveOrMedieval ? 'Wooden Trencher Bowl' : 'Mixing Bowl', actionLabel: 'Whisk & Toss', verb: 'mix' },
    {
      id: 'sink-rinse',
      label: scifi ? 'Hydro-Rinse' : primitiveOrMedieval ? 'Washbasin Rinse' : 'Sink Rinse',
      actionLabel: 'Rinse Fresh',
      verb: 'rinse',
    },
    { id: 'cold-plate', label: 'Cold Plate (No Cook)', actionLabel: 'Assemble Plate', verb: 'plate-cold' },
  ];
}

/** Era-adapted 7 cooking methods across all 13 built-in packs (`microwave` restricted to modern/solarpunk/scifi). */
export function cookMethodsForWorld(world: World): CookMethodSpec[] {
  const kit = String(world.flags.worldKit ?? '');
  const era = resolveWorldProfile(world).eraFamily;
  const primitiveOrMedieval = kit === 'primitive' || era === 'medieval' || era === 'arcane';
  const industrial = era === 'industrial' || kit === 'steampunk' || kit === 'industrial';
  const scifi = era === 'scifi' || kit === 'station' || kit === 'sci-fi';
  const hasElectric = !primitiveOrMedieval && !industrial;

  return [
    {
      id: 'cold-plate',
      label: 'Cold / No-Cook Plate',
      shortLabel: 'Cold Plate',
      actions: ['Arrange', 'Toss', 'Garnish'],
      heatRate: 0,
      donenessRate: 100,
      scorchRisk: false,
      eraAvailable: true,
    },
    {
      id: 'skillet',
      label: scifi ? 'Induction Skillet' : industrial ? 'Cast-Iron Skillet' : primitiveOrMedieval ? 'Hearth Skillet' : 'Stovetop Skillet',
      shortLabel: 'Skillet',
      actions: ['Add Heat', 'Stir Pan', 'Flip'],
      heatRate: 20,
      donenessRate: 28,
      scorchRisk: true,
      eraAvailable: true,
    },
    {
      id: 'saucepan',
      label: scifi ? 'Thermal Pot' : primitiveOrMedieval ? 'Iron Cauldron' : 'Saucepan & Simmer',
      shortLabel: primitiveOrMedieval ? 'Cauldron' : 'Saucepan',
      actions: ['Simmer', 'Stir', 'Reduce'],
      heatRate: 12,
      donenessRate: 24,
      scorchRisk: true,
      eraAvailable: true,
    },
    {
      id: 'oven',
      label: scifi ? 'Convection Chamber' : primitiveOrMedieval ? 'Stone Bake-Oven' : 'Oven & Bake Tray',
      shortLabel: 'Oven',
      actions: ['Roast', 'Baste', 'Door'],
      heatRate: 14,
      donenessRate: 26,
      scorchRisk: true,
      eraAvailable: true,
    },
    {
      id: 'kettle',
      label: scifi ? 'Thermal Brewer' : primitiveOrMedieval ? 'Hearth Kettle' : industrial ? 'Copper Kettle' : 'Electric Kettle',
      shortLabel: 'Kettle',
      actions: ['Boil', 'Steep', 'Pour'],
      heatRate: 16,
      donenessRate: 34,
      scorchRisk: false,
      eraAvailable: true,
    },
    {
      id: 'microwave',
      label: scifi ? 'Reheat Emitter' : 'Microwave',
      shortLabel: scifi ? 'Emitter' : 'Microwave',
      actions: ['Zap 30s', 'Stir', 'Check'],
      heatRate: 10,
      donenessRate: 38,
      scorchRisk: true,
      eraAvailable: hasElectric,
    },
    {
      id: 'grill-hearth',
      label: scifi ? 'Plasma Sear Grid' : primitiveOrMedieval ? 'Open Hearth & Spit' : industrial ? 'Coal Grill' : 'Charcoal Grill',
      shortLabel: primitiveOrMedieval ? 'Hearth' : 'Grill',
      actions: ['Stoke', 'Turn', 'Sear'],
      heatRate: 24,
      donenessRate: 30,
      scorchRisk: true,
      eraAvailable: true,
    },
  ];
}

/** Return only the cooking methods available in the current world's era. */
export function availableCookMethodsForWorld(world: World): CookMethodSpec[] {
  return cookMethodsForWorld(world).filter((m) => m.eraAvailable);
}

const EGG_RE = /\b(egg|eggs)\b/i;
const LIQUID_DAIRY_RE = /\b(milk|cream|honey|butter|oil|broth|water|syrup|juice|sauce)\b/i;
const PRODUCE_RE =
  /\b(tomato|tomatoes|spinach|berry|berries|potato|potatoes|mushroom|mushrooms|garlic|onion|herb|herbs|lettuce|carrot|pepper|apple|salad|basil|lemon)\b/i;
const BREAD_CHEESE_RE = /\b(sourdough|bread|toast|bun|cheddar|parmesan|cheese|tortilla|bagel|croissant)\b/i;
const MEAT_FISH_RE = /\b(chicken|beef|pork|salmon|fish|shrimp|prawn|duck|lamb|turkey|bacon|sausage|meat|seafood|poultry|steak|fillet|tofu)\b/i;
const DRY_BOIL_RE = /\b(oat|oats|pasta|noodle|noodles|spaghetti|rice|tea|coffee|soup|ramen)\b/i;

function classifyPickedItems(game: Game, pickedIds: readonly Id[]) {
  const res = {
    eggs: false,
    liquidOrDairy: false,
    produce: false,
    breadOrCheese: false,
    rawMeatFish: false,
    dryBoil: false,
    groceries: false,
    produceNames: [] as string[],
    hasRawRisk: false,
  };
  for (const id of pickedIds) {
    if (id === 'groceries') {
      res.groceries = true;
      res.hasRawRisk = true;
      continue;
    }
    const def = game.content.items.get(id);
    const label = def?.label ?? id;
    const text = `${id} ${label}`;
    const tags = def?.tags ?? [];
    if (isRawIllnessRiskItem(game, id)) res.hasRawRisk = true;
    if (EGG_RE.test(text) || tags.includes('egg') || tags.includes('eggs')) res.eggs = true;
    else if (MEAT_FISH_RE.test(text) || tags.some((t) => t === 'meat' || t === 'raw-meat' || t === 'poultry' || t === 'seafood' || t === 'fish'))
      res.rawMeatFish = true;
    else if (DRY_BOIL_RE.test(text)) res.dryBoil = true;
    else if (BREAD_CHEESE_RE.test(text) || tags.includes('bread') || tags.includes('baked')) res.breadOrCheese = true;
    else if (LIQUID_DAIRY_RE.test(text) || tags.includes('dairy')) res.liquidOrDairy = true;
    else if (PRODUCE_RE.test(text) || tags.includes('produce')) {
      res.produce = true;
      res.produceNames.push(label.replace(/^fresh\s+/i, ''));
    } else {
      res.produce = true;
    }
  }
  return res;
}

/** Return only the prep methods that make real sense for the picked ingredients. */
export function recommendedPrepMethodsFor(game: Game, pickedIds: readonly Id[]): PrepMethod[] {
  if (pickedIds.length === 0) return ['cutting-board', 'mixing-bowl', 'sink-rinse', 'cold-plate'];
  const c = classifyPickedItems(game, pickedIds);
  const out: PrepMethod[] = [];
  if (c.produce || c.rawMeatFish || c.groceries) out.push('cutting-board');
  if (c.eggs || c.liquidOrDairy || c.dryBoil || c.groceries) out.push('mixing-bowl');
  if (c.produce) out.push('sink-rinse');
  if (!c.hasRawRisk && (c.breadOrCheese || c.produce)) out.push('cold-plate');
  return out.length > 0 ? out : ['mixing-bowl'];
}

/**
 * Ingredient-aware natural-language suggestions:
 * - Eggs alone: NEVER suggests Cutting Board; offers Crack & Whisk in Bowl, Fry in Skillet, Boil in Pot, Bake in Oven.
 * - Eggs + Tomatoes: Chop Tomatoes on Board, Crack & Whisk in Bowl, Cook in Skillet.
 * - Bread + Cheese / Produce (no raw meat/eggs): Assemble Cold Plate / Sandwich, Grill in Skillet.
 */
export function suggestKitchenActionsFor(game: Game, pickedIds: readonly Id[]): KitchenSuggestion[] {
  if (pickedIds.length === 0) return [];
  const avail = new Set(availableCookMethodsForWorld(game.world).map((m) => m.id));
  const c = classifyPickedItems(game, pickedIds);
  const out: KitchenSuggestion[] = [];
  const push = (s: KitchenSuggestion) => {
    if (s.cookMethod && !avail.has(s.cookMethod)) return;
    if (!out.some((x) => x.id === s.id)) out.push(s);
  };

  if (c.eggs && !c.produce && !c.rawMeatFish && !c.groceries) {
    push({
      id: 'egg-whisk',
      label: 'Crack & Whisk in Bowl',
      kind: 'prep',
      prepMethod: 'mixing-bowl',
      cookMethod: 'skillet',
      primary: true,
      reason: 'Best for scrambled eggs or omelettes',
    });
    push({ id: 'egg-skillet', label: 'Fry in Skillet', kind: 'cook', cookMethod: 'skillet', reason: 'Quick sunny-side or fried eggs' });
    push({ id: 'egg-pot', label: 'Boil in Saucepan', kind: 'cook', cookMethod: 'saucepan', reason: 'Soft- or hard-boiled eggs' });
    push({ id: 'egg-oven', label: 'Bake in Oven', kind: 'cook', cookMethod: 'oven', reason: 'Baked eggs or frittata' });
    return out;
  }

  if (c.eggs && c.produce) {
    const prodLabel = c.produceNames[0] ? `Chop ${c.produceNames[0]} on Board` : 'Chop Produce on Board';
    push({
      id: 'prep-board',
      label: prodLabel,
      kind: 'prep',
      prepMethod: 'cutting-board',
      cookMethod: 'skillet',
      primary: true,
      reason: 'Dice before cooking with eggs',
    });
    push({
      id: 'prep-whisk',
      label: 'Crack & Whisk in Bowl',
      kind: 'prep',
      prepMethod: 'mixing-bowl',
      cookMethod: 'skillet',
      reason: 'Beat eggs & mix together',
    });
    push({ id: 'cook-skillet', label: 'Cook in Skillet', kind: 'cook', cookMethod: 'skillet', reason: 'Quick veggie scramble' });
    return out;
  }

  if (!c.hasRawRisk && c.breadOrCheese && !c.dryBoil && !c.rawMeatFish) {
    if (c.produce) {
      push({
        id: 'prep-rinse',
        label: 'Rinse Produce',
        kind: 'prep',
        prepMethod: 'sink-rinse',
        cookMethod: 'cold-plate',
        reason: 'Quick fresh rinse',
      });
    }
    push({
      id: 'cold-sandwich',
      label: c.produce ? 'Assemble Cold Plate / Sandwich' : 'Assemble Cold Sandwich',
      kind: 'plate-cold',
      prepMethod: 'cold-plate',
      cookMethod: 'cold-plate',
      primary: true,
      reason: 'Fresh, safe, no cooking needed',
    });
    push({ id: 'grill-skillet', label: 'Grill in Skillet', kind: 'cook', cookMethod: 'skillet', reason: 'Warm & crispy melt' });
    return out;
  }

  if (c.produce && !c.hasRawRisk && !c.dryBoil && !c.rawMeatFish && !c.groceries) {
    push({
      id: 'prep-rinse',
      label: 'Rinse Fresh at Sink',
      kind: 'prep',
      prepMethod: 'sink-rinse',
      cookMethod: 'cold-plate',
      primary: true,
      reason: 'Wash fresh produce cleanly',
    });
    push({
      id: 'prep-board',
      label: 'Chop on Board',
      kind: 'prep',
      prepMethod: 'cutting-board',
      cookMethod: 'cold-plate',
      reason: 'Slice for salad or cooking',
    });
    push({
      id: 'cold-salad',
      label: 'Assemble Cold Salad',
      kind: 'plate-cold',
      prepMethod: 'cold-plate',
      cookMethod: 'cold-plate',
      reason: 'Fresh & safe no-cook plate',
    });
    push({ id: 'cook-skillet', label: 'Sauté in Skillet', kind: 'cook', cookMethod: 'skillet', reason: 'Warm, savory veggies' });
    return out;
  }

  if (c.rawMeatFish) {
    push({
      id: 'prep-season-board',
      label: 'Season & Prep on Board',
      kind: 'prep',
      prepMethod: 'cutting-board',
      cookMethod: 'skillet',
      primary: true,
      reason: 'Trim & season before cooking',
    });
    push({ id: 'cook-sear', label: 'Sear in Skillet', kind: 'cook', cookMethod: 'skillet', reason: 'Fast golden crust' });
    push({ id: 'cook-oven', label: 'Roast in Oven', kind: 'cook', cookMethod: 'oven', reason: 'Even, juicy bake' });
    push({ id: 'cook-grill', label: 'Grill / Hearth', kind: 'cook', cookMethod: 'grill-hearth', reason: 'Smoky open-heat sear' });
    push({ id: 'cook-simmer', label: 'Simmer in Pot', kind: 'cook', cookMethod: 'saucepan', reason: 'Tender stew or braise' });
    return out;
  }

  if (c.dryBoil) {
    push({ id: 'cook-boil', label: 'Boil in Saucepan', kind: 'cook', cookMethod: 'saucepan', primary: true, reason: 'Classic boil or simmer' });
    push({ id: 'cook-kettle', label: 'Steep with Kettle', kind: 'cook', cookMethod: 'kettle', reason: 'Fast hot water prep' });
    push({ id: 'cook-micro', label: 'Quick Reheat (Microwave)', kind: 'cook', cookMethod: 'microwave', reason: 'Fast modern heat-up' });
    return out;
  }

  // Fallback for unpacked groceries bag or liquid/dairy combo
  if (c.liquidOrDairy && !c.groceries) {
    push({
      id: 'prep-mix',
      label: 'Mix in Bowl',
      kind: 'prep',
      prepMethod: 'mixing-bowl',
      cookMethod: 'saucepan',
      primary: true,
      reason: 'Blend liquids & dairy smoothly',
    });
    push({ id: 'cook-simmer', label: 'Warm in Saucepan', kind: 'cook', cookMethod: 'saucepan', reason: 'Gentle warming' });
    return out;
  }
  push({ id: 'cook-skillet', label: 'Cook in Skillet', kind: 'cook', cookMethod: 'skillet', primary: true, reason: 'All-purpose everyday meal' });
  push({ id: 'prep-board', label: 'Prep on Board', kind: 'prep', prepMethod: 'cutting-board', cookMethod: 'skillet', reason: 'Chop & season first' });
  push({ id: 'cook-oven', label: 'Bake in Oven', kind: 'cook', cookMethod: 'oven', reason: 'Hands-off roast' });
  return out;
}

/** Human-readable sensory stage for the burner dial & cooking HUD. */
export function cookSensoryStageOf(state: Pick<KitchenLiveState, 'cookMethod' | 'burnerLevel' | 'heatPct' | 'donenessPct' | 'panScorched'>): {
  stage: CookSensoryStage;
  label: string;
} {
  const cm = state.cookMethod ?? 'skillet';
  if (cm === 'cold-plate') return { stage: 'ready', label: 'Chilled & Ready!' };
  if (state.panScorched || state.heatPct >= 108) return { stage: 'scorched', label: 'Smoking / Scorched!' };
  if (state.heatPct >= 98) return { stage: 'smoking', label: 'Getting Hot — Stir or Lower Heat!' };
  if (state.donenessPct >= 82) return { stage: 'ready', label: 'Golden & Ready!' };
  if (state.donenessPct >= 35) {
    const verb =
      cm === 'oven' ? 'Roasting nicely' : cm === 'saucepan' ? 'Simmering gently' : cm === 'kettle' ? 'Boiling steadily' : 'Sizzling nicely';
    return { stage: 'cooking', label: verb };
  }
  if ((state.burnerLevel ?? 'med') === 'off') return { stage: 'cold', label: 'Burner Off (Holding warm)' };
  return { stage: 'warming', label: 'Warming up…' };
}

const RAW_RISK_RE = /\b(egg|eggs|chicken|beef|pork|salmon|fish|shrimp|prawn|duck|lamb|turkey|bacon|sausage|meat|seafood|poultry|steak|fillet)\b/i;

/**
 * Strict raw-illness check: returns `true` ONLY for raw meat, poultry, fish/seafood, eggs,
 * or unpacked mixed `groceries`. Produce, veggies, fruits, bread, cheese, milk, honey, oats,
 * tofu, mushrooms, and pasta are safe cold with zero raw-illness risk.
 */
export function isRawIllnessRiskItem(game: Game, itemId: Id): boolean {
  if (itemId === 'groceries') return true;
  const def = game.content.items.get(itemId);
  if (!def) return false;
  if (isReadyToEatItem(def)) return false;
  const tags = def.tags ?? [];
  if (tags.some((t) => t === 'cooked' || t === 'meal' || t === 'snack' || t === 'baked' || t === 'dairy' || t === 'produce')) return false;
  if (tags.some((t) => t === 'raw-meat' || t === 'meat' || t === 'poultry' || t === 'seafood' || t === 'fish' || t === 'egg' || t === 'eggs'))
    return true;
  return RAW_RISK_RE.test(itemId) || RAW_RISK_RE.test(def.label);
}

/** Read an actor's active live kitchen state, or `null` when idle. */
export function kitchenLiveOf(world: World, actorId: Id): KitchenLiveState | null {
  const s = kitchenMapOf(world)[actorId];
  return s && typeof s === 'object' ? s : null;
}

function isCookableOrFood(itemId: Id, def: ItemDef): boolean {
  if (itemId === 'groceries' || itemId.startsWith('ing.') || itemId === 'leftover-meal') return true;
  const tags = def.tags ?? [];
  return tags.some((t) => t === 'food' || t === 'ingredient' || t === 'snack' || t === 'meal' || t === 'produce' || t === 'cooking');
}

/** Inspect home Fridge/Freezer/Pantry and character pockets into deterministic visual shelf items. */
export function fridgeShelvesOf(game: Game, who: Id = game.player.id): FridgeShelfItem[] {
  const ch = game.world.characters[who];
  if (!ch) return [];
  const rows: FridgeShelfItem[] = [];
  const seen = new Set<string>();

  const pushFrom = (containerKey: string, map: Record<string, number>, shelf: FridgeShelfItem['shelf']) => {
    for (const [itemId, qty] of Object.entries(map)) {
      if (qty <= 0) continue;
      const def = game.content.items.get(itemId);
      if (!def || !isCookableOrFood(itemId, def)) continue;
      const fresh = freshnessOf(game, containerKey, itemId);
      if (fresh.state === 'spoiled') continue;
      const key = `${shelf}:${itemId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const colors = kitchenItemColors(itemId);
      rows.push({
        itemId,
        label: def.label,
        qty,
        shelf,
        freshnessState: fresh.state,
        readyToEat: isReadyToEatItem(def),
        colorHex: colors.colorHex,
        accentHex: colors.accentHex,
      });
    }
  };

  if (ch.homeId && ch.location === ch.homeId) {
    const fridgeId = homeContainerId(ch.homeId, 'fridge');
    const freezerId = homeContainerId(ch.homeId, 'freezer');
    const pantryId = homeContainerId(ch.homeId, 'pantry');
    pushFrom(fridgeId, containerContents(game, fridgeId), 'cold');
    pushFrom(freezerId, containerContents(game, freezerId), 'cold');
    pushFrom(pantryId, containerContents(game, pantryId), 'pantry');
  }
  pushFrom('person', ch.inventory, 'pockets');

  const shelfRank: Record<FridgeShelfItem['shelf'], number> = { cold: 0, pantry: 1, pockets: 2 };
  return rows.sort((a, b) => shelfRank[a.shelf] - shelfRank[b.shelf] || a.label.localeCompare(b.label));
}

/**
 * Resolve either a matched known recipe, a single-item cook spec, or a balanced
 * improvised freestyle `RecipeDef` (including starter `groceries` on Day 1).
 */
export function buildImprovisedRecipe(game: Game, ingredientIds: readonly Id[], seasoningIds: readonly Id[] = []): RecipeDef | null {
  const unique = [...new Set(ingredientIds.filter(Boolean))];
  if (unique.length === 0) return null;

  const matched = matchRecipeForIngredients(game, unique);
  if (matched) return matched;

  if (unique.length === 1 && unique[0] !== 'groceries') {
    const single = buildSingleItemRecipe(game, unique[0]!, 'appliance:stovetop', [...seasoningIds]);
    if (single) return single;
  }

  const labels = unique.map((id) => game.content.items.get(id)?.label ?? id);
  const title =
    unique.length === 1 && unique[0] === 'groceries'
      ? 'Homemade Skillet Meal'
      : labels.length <= 2
        ? `${labels.join(' & ')} Dish`
        : `${labels[0]} & Kitchen Medley`;

  const ingredients: Record<Id, number> = {};
  for (const id of unique) ingredients[id] = 1;

  return {
    id: `improv:${unique.slice().sort().join('+')}`,
    label: title,
    category: 'Lunch',
    description: `Improvised dish made from ${labels.join(', ')}.`,
    ingredients,
    appliance: 'appliance:stovetop',
    minutes: 18,
    difficulty: 15,
    food: Math.min(72, 34 + unique.length * 10 + seasoningIds.length * 4),
    fun: 8 + seasoningIds.length * 2,
    energy: 4,
    dishes: 1,
    tags: ['freestyle'],
  };
}

function writeState(game: Game, state: KitchenLiveState): void {
  game.emit('world.kitchen.state', { state });
}

function clearState(game: Game, actorId: Id): void {
  if (kitchenLiveOf(game.world, actorId)) game.emit('world.kitchen.clear', { actorId });
}

/** Open the Fridge/Larder live in-world and sync the `LiveInteractionHud` session. */
export function openFridgeLive(game: Game, actorId: Id = game.player.id, placeId?: Id): KitchenLiveState {
  const actor = game.world.characters[actorId];
  const loc = placeId ?? actor?.location ?? game.player.location;
  const labels = kitchenEraLabelsOf(game.world);
  const prev = kitchenLiveOf(game.world, actorId);
  const state: KitchenLiveState = {
    actorId,
    placeId: loc,
    stage: 'fridge',
    pickedItems: prev ? [...prev.pickedItems] : [],
    ...(prev?.recipeId ? { recipeId: prev.recipeId } : {}),
    ...(prev?.recipeTitle ? { recipeTitle: prev.recipeTitle } : {}),
    portions: prev?.portions ?? 1,
    ...(prev?.prepMethod ? { prepMethod: prev.prepMethod } : {}),
    ...(prev?.cookMethod ? { cookMethod: prev.cookMethod } : {}),
    heatPct: 0,
    donenessPct: 0,
    chopsDone: 0,
    seasoningIds: [],
    qualityScore: 58,
    startedAt: game.world.time,
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-fridge',
      stationId: `${loc}:fridge`,
      label: labels.coldStorage,
      placeId: loc,
      focusCamera: true,
    });
  }
  return state;
}

/** Set meal batch size (`1` Solo, `2` Share for Two, `4` Family Feast). */
export function setKitchenPortions(game: Game, actorId: Id, portions: MealPortions): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId) ?? openFridgeLive(game, actorId);
  const clean: MealPortions = portions === 4 ? 4 : portions === 2 ? 2 : 1;
  const next: KitchenLiveState = { ...cur, portions: clean };
  writeState(game, next);
  return next;
}

/** Select or clear a Recipe Guide inside the open fridge (highlights needed shelf items). */
export function selectKitchenRecipeGuide(game: Game, actorId: Id, recipeId: Id | null, opts?: { autoPick?: boolean }): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId) ?? openFridgeLive(game, actorId);
  if (!recipeId) {
    const next: KitchenLiveState = { ...cur };
    delete next.recipeId;
    delete next.recipeTitle;
    writeState(game, next);
    return next;
  }
  const rec = recipesOf(game).find((r) => r.id === recipeId);
  if (!rec) return cur;
  let pickedItems = [...cur.pickedItems];
  if (opts?.autoPick) {
    const shelf = new Set(fridgeShelvesOf(game, actorId).map((s) => s.itemId));
    pickedItems = Object.keys(rec.ingredients)
      .filter((id) => shelf.has(id))
      .slice(0, 5);
  }
  const next: KitchenLiveState = { ...cur, recipeId: rec.id, recipeTitle: rec.label, pickedItems };
  writeState(game, next);
  return next;
}

/** Toggle an ingredient into/out of the actor's hands from the fridge/larder/pockets. */
export function toggleFridgePick(game: Game, actorId: Id, itemId: Id, recipeId?: Id): KitchenLiveState {
  const cur = kitchenLiveOf(game.world, actorId) ?? openFridgeLive(game, actorId);
  const exists = cur.pickedItems.includes(itemId);
  const pickedItems = exists
    ? cur.pickedItems.filter((id) => id !== itemId)
    : cur.pickedItems.length < 5
      ? [...cur.pickedItems, itemId]
      : cur.pickedItems;
  const matched = recipeId ? recipesOf(game).find((r) => r.id === recipeId) : undefined;
  const next: KitchenLiveState = {
    ...cur,
    pickedItems,
    ...(matched ? { recipeId: matched.id, recipeTitle: matched.label } : {}),
  };
  writeState(game, next);
  return next;
}

/** Select the optional prep method (`cutting-board`, `mixing-bowl`, `sink-rinse`, `cold-plate`). */
export function setKitchenPrepMethod(game: Game, actorId: Id, method: PrepMethod): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId) ?? openFridgeLive(game, actorId);
  const changed = cur.prepMethod !== method;
  const next: KitchenLiveState = {
    ...cur,
    prepMethod: method,
    ...(changed ? { prepProgressPct: 0, prepDone: false } : {}),
    ...(method === 'cold-plate' ? { cookMethod: 'cold-plate' as CookMethod } : {}),
  };
  writeState(game, next);
  if (changed && cur.stage === 'prep' && actorId === game.player.id) {
    const spec = prepMethodsForWorld(game.world).find((m) => m.id === method);
    const keepFpv = Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-prep',
      stationId: `${cur.placeId}:prep`,
      label: spec?.label ?? kitchenEraLabelsOf(game.world).prep,
      placeId: cur.placeId,
      focusCamera: true,
      ...(keepFpv ? { firstPerson: true } : {}),
    });
  }
  return next;
}

/** Select the cooking method (falls back to `'skillet'` if requested method is unavailable in the current era). */
export function setKitchenCookMethod(game: Game, actorId: Id, method: CookMethod): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId) ?? openFridgeLive(game, actorId);
  const spec = cookMethodsForWorld(game.world).find((m) => m.id === method);
  const resolved: CookMethod = spec && spec.eraAvailable ? method : 'skillet';
  const changed = cur.cookMethod !== resolved;
  const next: KitchenLiveState = {
    ...cur,
    cookMethod: resolved,
    ...(resolved === 'cold-plate' ? { heatPct: 0, donenessPct: 100, burnerLevel: 'off' as BurnerLevel } : {}),
    ...(resolved === 'oven' ? { ovenDoorOpen: true } : {}),
  };
  writeState(game, next);
  if (changed && cur.stage === 'stove' && actorId === game.player.id) {
    const activeSpec = cookMethodsForWorld(game.world).find((m) => m.id === resolved);
    const keepFpv = Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-stove',
      stationId: `${cur.placeId}:stove`,
      label: activeSpec?.label ?? kitchenEraLabelsOf(game.world).stove,
      placeId: cur.placeId,
      focusCamera: true,
      ...(keepFpv ? { firstPerson: true } : {}),
    });
  }
  return next;
}

/** Set the physical burner/heat dial (`off | low | med | high`) during live cooking. */
export function setKitchenBurnerLevel(game: Game, actorId: Id, level: BurnerLevel): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) return null;
  let heatPct = cur.heatPct;
  if (level === 'off') heatPct = Math.min(heatPct, 40);
  else if (level === 'low') heatPct = Math.max(50, Math.min(68, heatPct || 58));
  else if (level === 'med') heatPct = Math.max(68, Math.min(82, heatPct || 74));
  else heatPct = Math.max(88, heatPct);
  const next: KitchenLiveState = { ...cur, burnerLevel: level, heatPct };
  writeState(game, next);
  return next;
}

/** 1-click Quick Finish: brings any active heated dish cleanly to Golden & Ready! (never burns). */
export function quickFinishKitchenCook(game: Game, actorId: Id = game.player.id): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur || cur.stage !== 'stove') return cur;
  const next: KitchenLiveState = {
    ...cur,
    donenessPct: 92,
    heatPct: 78,
    qualityScore: Math.max(cur.qualityScore, 80),
    burnerLevel: 'off',
    panScorched: false,
  };
  writeState(game, next);
  return next;
}

/** Move picked items from fridge/larder onto the chosen optional prep station. */
export function startKitchenPrep(game: Game, actorId: Id = game.player.id, method?: PrepMethod): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) return null;
  const prepMethod: PrepMethod = method ?? cur.prepMethod ?? 'cutting-board';
  const changedMethod = cur.prepMethod !== prepMethod;
  const spec = prepMethodsForWorld(game.world).find((m) => m.id === prepMethod);
  const next: KitchenLiveState = {
    ...cur,
    stage: 'prep',
    prepMethod,
    prepProgressPct: changedMethod ? 0 : (cur.prepProgressPct ?? 0),
    prepDone: changedMethod ? false : Boolean(cur.prepDone),
    ...(prepMethod === 'cold-plate' ? { cookMethod: 'cold-plate' as CookMethod } : {}),
  };
  writeState(game, next);
  if (actorId === game.player.id) {
    const keepFpv = Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-prep',
      stationId: `${cur.placeId}:prep`,
      label: spec?.label ?? kitchenEraLabelsOf(game.world).prep,
      placeId: cur.placeId,
      focusCamera: true,
      ...(keepFpv ? { firstPerson: true } : {}),
    });
  }
  return next;
}

/** Perform an interactive finite prep step (`chop` x3, `mix` x2, `rinse` x2 -> 100% Done, or `season`). */
export function stepKitchenPrep(game: Game, actorId: Id, action: 'chop' | 'season' | 'mix' | 'rinse', seasoningId?: Id): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) return null;
  let chopsDone = cur.chopsDone;
  let rinsed = cur.rinsed;
  let mixed = cur.mixed;
  let prepProgressPct = cur.prepProgressPct ?? 0;
  let prepDone = Boolean(cur.prepDone);
  const seasoningIds = [...cur.seasoningIds];
  let qualityScore = cur.qualityScore;

  if (action === 'season') {
    if (seasoningId && !seasoningIds.includes(seasoningId)) {
      seasoningIds.push(seasoningId);
      qualityScore = Math.min(100, qualityScore + 5);
    }
  } else if (prepDone) {
    // Finite prep complete — prevent spamming past 100% / '20 prep'!
    return cur;
  } else if (action === 'chop') {
    chopsDone += 1;
    prepProgressPct = Math.min(100, prepProgressPct + 34);
    prepDone = prepProgressPct >= 100;
    qualityScore = Math.min(100, qualityScore + 6);
  } else if (action === 'mix') {
    mixed = true;
    chopsDone += 1;
    prepProgressPct = Math.min(100, prepProgressPct + 50);
    prepDone = prepProgressPct >= 100;
    qualityScore = Math.min(100, qualityScore + 7);
  } else if (action === 'rinse') {
    prepProgressPct = Math.min(100, prepProgressPct + 50);
    prepDone = prepProgressPct >= 100;
    qualityScore = Math.min(100, qualityScore + (rinsed ? 2 : 6));
    rinsed = true;
  }
  const next: KitchenLiveState = {
    ...cur,
    chopsDone,
    seasoningIds,
    qualityScore,
    prepProgressPct,
    prepDone,
    ...(rinsed !== undefined ? { rinsed } : {}),
    ...(mixed !== undefined ? { mixed } : {}),
  };
  writeState(game, next);
  return next;
}

/** Transition onto the live cooking station (or cold plate assembly) with method-tuned initial state. */
export function startKitchenStove(game: Game, actorId: Id = game.player.id, method?: CookMethod): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId) ?? openFridgeLive(game, actorId);
  const requested: CookMethod = method ?? cur.cookMethod ?? 'skillet';
  const spec = cookMethodsForWorld(game.world).find((m) => m.id === requested);
  const cookMethod: CookMethod = spec && spec.eraAvailable ? requested : 'skillet';
  const isCold = cookMethod === 'cold-plate';
  const isOven = cookMethod === 'oven';
  const next: KitchenLiveState = {
    ...cur,
    stage: 'stove',
    cookMethod,
    burnerLevel: isCold ? 'off' : (cur.burnerLevel ?? 'med'),
    heatPct: isCold ? 0 : Math.max(55, cur.heatPct),
    donenessPct: isCold ? 100 : Math.max(10, cur.donenessPct),
    ...(isOven ? { ovenDoorOpen: true } : {}),
    ...(isCold ? { panScorched: false } : {}),
  };
  writeState(game, next);
  if (actorId === game.player.id) {
    const keepFpv = Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
    const activeSpec = cookMethodsForWorld(game.world).find((m) => m.id === cookMethod);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-stove',
      stationId: `${cur.placeId}:stove`,
      label: activeSpec?.label ?? kitchenEraLabelsOf(game.world).stove,
      placeId: cur.placeId,
      focusCamera: true,
      ...(keepFpv ? { firstPerson: true } : {}),
    });
  }
  return next;
}

/** Perform a live cooking step respecting method tuning & `Cozy` / `Living` / `Hardcore` heat realism. */
export function stepKitchenStove(game: Game, actorId: Id, action: 'heat' | 'stir' | 'flip' | 'toggle-oven-door'): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) return null;
  const method: CookMethod = cur.cookMethod ?? 'skillet';
  if (action === 'toggle-oven-door') {
    const next: KitchenLiveState = {
      ...cur,
      ovenDoorOpen: cur.ovenDoorOpen === false,
      qualityScore: Math.min(100, cur.qualityScore + 2),
    };
    writeState(game, next);
    return next;
  }

  const cozy = economyRealismOf(game) === 'cozy';
  let heatPct = cur.heatPct;
  let donenessPct = cur.donenessPct;
  let qualityScore = cur.qualityScore;
  let ovenDoorOpen = cur.ovenDoorOpen;
  let panScorched = cur.panScorched;

  if (method === 'cold-plate') {
    donenessPct = 100;
    heatPct = 0;
    qualityScore = Math.min(100, qualityScore + (action === 'flip' ? 5 : 4));
  } else if (method === 'saucepan') {
    if (action === 'heat') {
      heatPct = Math.min(cozy ? 90 : 114, heatPct + 12);
      donenessPct = Math.min(100, donenessPct + 24);
      qualityScore = !cozy && heatPct > 105 ? Math.max(20, qualityScore - 8) : Math.min(100, qualityScore + 5);
    } else if (action === 'stir') {
      heatPct = heatPct > 74 ? Math.max(66, heatPct - 14) : Math.min(76, heatPct + 6);
      donenessPct = Math.min(100, donenessPct + 22);
      qualityScore = Math.min(100, qualityScore + 8);
    } else {
      heatPct = Math.max(62, heatPct - 8);
      donenessPct = Math.min(100, donenessPct + 26);
      qualityScore = Math.min(100, qualityScore + 9);
    }
  } else if (method === 'oven') {
    if (action === 'heat') {
      ovenDoorOpen = false;
      heatPct = Math.min(cozy ? 92 : 118, heatPct + 14);
      donenessPct = Math.min(100, donenessPct + 26);
      qualityScore = !cozy && heatPct > 105 ? Math.max(18, qualityScore - 10) : Math.min(100, qualityScore + 6);
    } else if (action === 'stir') {
      heatPct = Math.max(68, heatPct - 10);
      donenessPct = Math.min(100, donenessPct + 22);
      qualityScore = Math.min(100, qualityScore + 8);
    } else {
      ovenDoorOpen = ovenDoorOpen === false;
      heatPct = Math.max(64, heatPct - 8);
      donenessPct = Math.min(100, donenessPct + 18);
      qualityScore = Math.min(100, qualityScore + 5);
    }
  } else if (method === 'kettle') {
    if (action === 'heat') {
      heatPct = Math.min(100, heatPct + 18);
      donenessPct = Math.min(100, donenessPct + 34);
      qualityScore = Math.min(100, qualityScore + 4);
    } else if (action === 'stir') {
      donenessPct = Math.min(100, donenessPct + 30);
      qualityScore = Math.min(100, qualityScore + 6);
    } else {
      donenessPct = 100;
      qualityScore = Math.min(100, qualityScore + 6);
    }
  } else if (method === 'microwave') {
    if (action === 'heat') {
      heatPct = Math.min(cozy ? 90 : 110, heatPct + 10);
      donenessPct = Math.min(100, donenessPct + 38);
      qualityScore = !cozy && heatPct > 105 ? Math.max(25, qualityScore - 6) : Math.min(100, qualityScore + 3);
    } else if (action === 'stir') {
      heatPct = Math.max(58, heatPct - 12);
      donenessPct = Math.min(100, donenessPct + 20);
      qualityScore = Math.min(100, qualityScore + 6);
    } else {
      donenessPct = Math.min(100, donenessPct + 14);
      qualityScore = Math.min(100, qualityScore + 4);
    }
  } else if (method === 'grill-hearth') {
    if (action === 'heat') {
      heatPct = Math.min(cozy ? 95 : 128, heatPct + 24);
      donenessPct = Math.min(100, donenessPct + 30);
      qualityScore = !cozy && heatPct > 105 ? Math.max(15, qualityScore - 12) : Math.min(100, qualityScore + 5);
    } else if (action === 'stir') {
      heatPct = heatPct > 80 ? Math.max(70, heatPct - 16) : Math.min(82, heatPct + 8);
      donenessPct = Math.min(100, donenessPct + 24);
      qualityScore = Math.min(100, qualityScore + 8);
    } else {
      heatPct = heatPct > 84 ? Math.max(72, heatPct - 14) : Math.min(88, heatPct + 10);
      donenessPct = Math.min(100, donenessPct + 30);
      qualityScore = Math.min(100, qualityScore + 10);
    }
  } else {
    // Classic skillet math (preserved verbatim for Slice 8..12b parity)
    if (action === 'heat') {
      heatPct = Math.min(cozy ? 95 : 125, heatPct + 20);
      donenessPct = Math.min(100, donenessPct + 28);
      if (!cozy && heatPct > 100) qualityScore = Math.max(15, qualityScore - 12);
      else qualityScore = Math.min(100, qualityScore + 4);
    } else if (action === 'stir') {
      heatPct = heatPct > 78 ? Math.max(68, heatPct - 18) : Math.min(78, heatPct + 8);
      donenessPct = Math.min(100, donenessPct + 24);
      qualityScore = Math.min(100, qualityScore + 8);
    } else {
      heatPct = heatPct > 80 ? Math.max(70, heatPct - 16) : Math.min(82, heatPct + 10);
      donenessPct = Math.min(100, donenessPct + 32);
      qualityScore = Math.min(100, qualityScore + 10);
    }
  }

  if (!cozy && heatPct > 105 && method !== 'kettle') panScorched = true;

  let midCookDash = cur.midCookDash;
  let fridgeLeftAjar = Boolean(cur.fridgeLeftAjar);
  let counterMessLevel = cur.counterMessLevel ?? 0;
  let extraDirtyDishes = cur.extraDirtyDishes ?? 0;
  let roleplayCaption = cur.roleplayCaption;
  if (cur.cookingStyle === 'sloppy' && method !== 'cold-plate') {
    const dashesDone = midCookDash?.dashesDone ?? 0;
    if (!midCookDash?.active && dashesDone === 0 && donenessPct >= 25) {
      midCookDash = {
        active: true,
        itemLabel: 'Butter',
        fromStorage: 'fridge',
        caption: "Wait — where's the butter?!",
        dashesDone: 0,
      };
      fridgeLeftAjar = true;
      counterMessLevel = Math.min(3, counterMessLevel + 1);
      extraDirtyDishes = Math.min(2, extraDirtyDishes + 1);
      roleplayCaption = "Wait — where's the butter?!";
    } else if (!midCookDash?.active && dashesDone === 1 && donenessPct >= 58) {
      midCookDash = {
        active: true,
        itemLabel: 'Spice jar',
        fromStorage: 'pantry',
        caption: 'Oops, forgot the spice jar!',
        dashesDone: 1,
      };
      counterMessLevel = Math.min(3, counterMessLevel + 1);
      extraDirtyDishes = Math.min(2, extraDirtyDishes + 1);
      roleplayCaption = 'Oops, forgot the spice jar!';
    }
  }

  const next: KitchenLiveState = {
    ...cur,
    heatPct,
    donenessPct,
    qualityScore,
    ...(ovenDoorOpen !== undefined ? { ovenDoorOpen } : {}),
    ...(panScorched !== undefined ? { panScorched } : {}),
    ...(midCookDash ? { midCookDash } : {}),
    ...(fridgeLeftAjar ? { fridgeLeftAjar: true } : {}),
    ...(counterMessLevel > 0 ? { counterMessLevel } : {}),
    ...(extraDirtyDishes > 0 ? { extraDirtyDishes } : {}),
    ...(roleplayCaption ? { roleplayCaption } : {}),
  };
  writeState(game, next);
  return next;
}

/**
 * Gentle deterministic real-time heat tick while cooking (`stage === 'stove'`).
 * - `Cozy`: caps heat <= 92 and never scorches unattended pans.
 * - `Living`: ramps heat +4%/sec past 95% doneness; scorches past 108%.
 * - `Hardcore`: ramps heat +7%/sec past 90% doneness; scorches past 104%.
 * Only emits `world.kitchen.state` when integer state changes (keeps save logs compact).
 */
export function tickKitchenLiveHeat(game: Game, actorId: Id = game.player.id, dtSec = 1.5): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur || cur.stage !== 'stove') return cur;
  const method: CookMethod = cur.cookMethod ?? 'skillet';
  if (method === 'cold-plate' || dtSec <= 0) return cur;

  const realism = economyRealismOf(game);
  const burner: BurnerLevel = cur.burnerLevel ?? 'med';
  const dt = Math.min(10, dtSec);
  let heatPct = cur.heatPct;
  let donenessPct = cur.donenessPct;
  let qualityScore = cur.qualityScore;
  let panScorched = Boolean(cur.panScorched);

  const style = cur.cookingStyle ?? 'everyday';
  const styleMult = style === 'mise-en-place' ? 0.8 : style === 'sloppy' ? 1.25 : 1.0;

  let midCookDash = cur.midCookDash;
  let fridgeLeftAjar = Boolean(cur.fridgeLeftAjar);
  let counterMessLevel = cur.counterMessLevel ?? 0;
  let extraDirtyDishes = cur.extraDirtyDishes ?? 0;
  let roleplayCaption = cur.roleplayCaption;

  if (style === 'sloppy') {
    const dashesDone = midCookDash?.dashesDone ?? 0;
    if (!midCookDash?.active && dashesDone === 0 && donenessPct >= 25) {
      midCookDash = {
        active: true,
        itemLabel: 'Butter',
        fromStorage: 'fridge',
        caption: "Wait — where's the butter?!",
        dashesDone: 0,
      };
      fridgeLeftAjar = true;
      counterMessLevel = Math.min(3, counterMessLevel + 1);
      extraDirtyDishes = Math.min(2, extraDirtyDishes + 1);
      roleplayCaption = "Wait — where's the butter?!";
    } else if (!midCookDash?.active && dashesDone === 1 && donenessPct >= 58) {
      midCookDash = {
        active: true,
        itemLabel: 'Spice jar',
        fromStorage: 'pantry',
        caption: 'Oops, forgot the spice jar!',
        dashesDone: 1,
      };
      counterMessLevel = Math.min(3, counterMessLevel + 1);
      extraDirtyDishes = Math.min(2, extraDirtyDishes + 1);
      roleplayCaption = 'Oops, forgot the spice jar!';
    }
  }

  if (burner === 'off') {
    heatPct = Math.max(35, heatPct - dt * 5);
  } else if (burner === 'low') {
    donenessPct = Math.min(100, donenessPct + dt * 4.5);
    heatPct = Math.min(74, Math.max(heatPct, 52) + dt * 1.2 * styleMult);
  } else if (realism === 'cozy') {
    const rate = burner === 'high' ? 11 : 7.5;
    donenessPct = Math.min(100, donenessPct + dt * rate);
    heatPct = Math.min(92, heatPct + dt * (burner === 'high' ? 3 : 1.5) * styleMult);
    panScorched = false;
  } else if (method === 'kettle') {
    donenessPct = Math.min(100, donenessPct + dt * 8.5);
    heatPct = Math.min(100, heatPct + dt * 3 * styleMult);
  } else {
    const isHardcore = realism === 'hardcore';
    const isHigh = burner === 'high';
    donenessPct = Math.min(100, donenessPct + dt * (isHigh ? 12 : 7.5));
    const overThreshold = isHigh ? 88 : isHardcore ? 90 : 95;
    if (donenessPct >= overThreshold) {
      heatPct = Math.min(130, heatPct + dt * (isHigh ? (isHardcore ? 10 : 6.5) : isHardcore ? 7 : 4) * styleMult);
      const scorchAt = isHardcore ? 104 : 108;
      if (heatPct >= scorchAt && !panScorched) {
        panScorched = true;
        qualityScore = Math.max(15, qualityScore - (isHardcore ? 10 : 6));
      }
    } else if (isHigh && heatPct < 96) {
      heatPct = Math.min(96, heatPct + dt * 3.5 * styleMult);
      qualityScore = Math.min(100, qualityScore + 1);
    }
  }

  const nextHeat = Math.round(heatPct);
  const nextDone = Math.round(donenessPct);
  const nextScore = Math.round(qualityScore);
  const dashChanged =
    Boolean(midCookDash?.active) !== Boolean(cur.midCookDash?.active) || (midCookDash?.dashesDone ?? 0) !== (cur.midCookDash?.dashesDone ?? 0);
  if (
    !dashChanged &&
    nextHeat === Math.round(cur.heatPct) &&
    nextDone === Math.round(cur.donenessPct) &&
    nextScore === Math.round(cur.qualityScore) &&
    panScorched === Boolean(cur.panScorched)
  ) {
    return cur;
  }

  const next: KitchenLiveState = {
    ...cur,
    heatPct: nextHeat,
    donenessPct: nextDone,
    qualityScore: nextScore,
    ...(panScorched ? { panScorched: true } : {}),
    ...(midCookDash ? { midCookDash } : {}),
    ...(fridgeLeftAjar ? { fridgeLeftAjar: true } : {}),
    ...(counterMessLevel > 0 ? { counterMessLevel } : {}),
    ...(extraDirtyDishes > 0 ? { extraDirtyDishes } : {}),
    ...(roleplayCaption ? { roleplayCaption } : {}),
  };
  writeState(game, next);
  return next;
}

/** Evaluate joy, energy, food multiplier, and raw illness risk from doneness, heat, method, and seasoning. */
function evaluateMealQuality(game: Game, cur: KitchenLiveState, effectiveIds: readonly Id[]) {
  const method: CookMethod = cur.cookMethod ?? 'skillet';
  const hasRawIngredient = effectiveIds.some((id) => isRawIllnessRiskItem(game, id));
  const rawRisk = cur.donenessPct < 50 && hasRawIngredient;
  const score = Math.max(10, Math.min(100, Math.round(cur.qualityScore)));
  const isBurnt = Boolean(cur.panScorched) || cur.heatPct > 105 || score < 35;

  if (rawRisk) {
    return {
      qualityKind: 'raw' as MealQualityKind,
      tierLabel: 'Raw / Undercooked',
      foodMult: 0.65,
      funGain: -4,
      energyGain: -2,
      score,
      rawRisk: true,
    };
  }
  if (isBurnt) {
    return { qualityKind: 'burnt' as MealQualityKind, tierLabel: 'Burnt', foodMult: 0.6, funGain: -8, energyGain: -4, score, rawRisk: false };
  }
  if (method === 'cold-plate' && !hasRawIngredient) {
    const prepped = cur.chopsDone > 0 || Boolean(cur.mixed) || Boolean(cur.rinsed);
    if (prepped && cur.seasoningIds.length >= 2) {
      return {
        qualityKind: 'spiced-feast' as MealQualityKind,
        tierLabel: 'Seasoned Cold Platter',
        foodMult: 1.28,
        funGain: 15,
        energyGain: 6,
        score: Math.max(score, 85),
        rawRisk: false,
      };
    }
    if (prepped || cur.seasoningIds.length >= 1) {
      return {
        qualityKind: 'tasty' as MealQualityKind,
        tierLabel: 'Fresh Cold Plate',
        foodMult: 1.15,
        funGain: 9,
        energyGain: 4,
        score: Math.max(score, 72),
        rawRisk: false,
      };
    }
    return {
      qualityKind: 'bland' as MealQualityKind,
      tierLabel: 'Simple Cold Plate',
      foodMult: 1.0,
      funGain: 3,
      energyGain: 2,
      score,
      rawRisk: false,
    };
  }
  if (score >= 85 && cur.seasoningIds.length >= 2 && cur.donenessPct >= 75) {
    return {
      qualityKind: 'spiced-feast' as MealQualityKind,
      tierLabel: 'Spiced Chef-Grade Feast',
      foodMult: 1.35,
      funGain: 16,
      energyGain: 6,
      score,
      rawRisk: false,
    };
  }
  if (score >= 70 && cur.seasoningIds.length >= 1) {
    return { qualityKind: 'tasty' as MealQualityKind, tierLabel: 'Delicious', foodMult: 1.18, funGain: 9, energyGain: 3, score, rawRisk: false };
  }
  return { qualityKind: 'bland' as MealQualityKind, tierLabel: 'Unseasoned', foodMult: 1.0, funGain: 1, energyGain: 0, score, rawRisk: false };
}

/**
 * Plate the cooked (or undercooked/raw!) meal, consume real ingredients, award cooking XP,
 * and dirty dishes scaled by batch size. Food/fun fulfillment & raw-food illness trigger when eaten.
 */
export function plateKitchenMeal(
  game: Game,
  actorId: Id = game.player.id,
  opts?: { eatFromPan?: boolean },
): { ok: boolean; needsPlate?: boolean; ateFromPan?: boolean; summary?: PlatedMealSummary; notice: string } {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) return { ok: false, notice: 'No active cooking session.' };

  const dw = dishwareStateOf(game.world, cur.placeId);
  let ateFromPan = Boolean(opts?.eatFromPan);
  if (!ateFromPan && !dw.autoGrabPlate && !cur.holdingCleanPlate) {
    return {
      ok: false,
      needsPlate: true,
      notice: 'Grab a clean plate from the cupboard first (or eat straight from the pan).',
    };
  }
  if (!ateFromPan) {
    if (cur.holdingCleanPlate) {
      // Plate already in hand
    } else if (dw.cleanPlates > 0) {
      game.emit('world.kitchen.dishware', { placeId: cur.placeId, state: { ...dw, cleanPlates: dw.cleanPlates - 1 } });
    } else if (dw.dryingPlates > 0) {
      game.emit('world.kitchen.dishware', { placeId: cur.placeId, state: { ...dw, dryingPlates: dw.dryingPlates - 1 } });
    } else {
      // Zero soft-lock: if all plates are dirty, eat straight from the pan/pot!
      ateFromPan = true;
    }
  }

  // Clear any matching parked cook slot when plating finishes
  const slotId = cookSlotIdForMethod(cur.cookMethod ?? 'skillet');
  if (cookSlotsMapOf(game.world)[cookSlotKey(cur.placeId, slotId)]) {
    game.emit('world.kitchen.slot.clear', { key: cookSlotKey(cur.placeId, slotId) });
  }

  const shelfIds = fridgeShelvesOf(game, actorId).map((s) => s.itemId);
  const effectiveIds = cur.pickedItems.length > 0 ? cur.pickedItems : shelfIds.slice(0, 1);
  const recipe =
    (cur.recipeId ? recipesOf(game).find((r) => r.id === cur.recipeId) : undefined) ?? buildImprovisedRecipe(game, effectiveIds, cur.seasoningIds);

  if (!recipe) {
    return { ok: false, notice: 'Grab at least one ingredient before plating.' };
  }

  let sloppyCaption: string | undefined;
  let effectiveCur = cur;
  if (cur.cookingStyle === 'sloppy') {
    const delta = Math.round(diceFor(game, `sloppy-cook:${cur.startedAt}:${actorId}:${cur.pickedItems.join(',')}`).next() * 22) - 12;
    effectiveCur = { ...cur, qualityScore: Math.max(10, Math.min(100, cur.qualityScore + delta)) };
    if (delta >= 7) sloppyCaption = 'Messy process, surprisingly delicious comfort meal!';
    else if (delta <= -8) sloppyCaption = 'A bit chaotic — came out uneven.';
  } else if (cur.cookingStyle === 'mise-en-place' && !cur.miseEnPlaceReady) {
    effectiveCur = { ...cur, qualityScore: Math.min(100, cur.qualityScore + 6), miseEnPlaceReady: true };
  }

  const sparkling = isSparklingKitchen(game.world, cur.placeId);
  const evalQRaw = evaluateMealQuality(game, effectiveCur, effectiveIds);
  const evalQ = sparkling
    ? {
        ...evalQRaw,
        score: Math.min(100, evalQRaw.score + Math.round(evalQRaw.score * 0.1)),
        funGain: evalQRaw.funGain + Math.max(1, Math.round(Math.abs(evalQRaw.funGain) * 0.1)),
      }
    : evalQRaw;
  const baseFood = recipe.food || 42;
  const foodGain = Math.round(baseFood * evalQ.foodMult);
  const funGain = ateFromPan ? evalQ.funGain - 2 : evalQ.funGain;
  const portions: MealPortions = cur.portions ?? 1;
  const baseTitle = portions === 4 ? `Family ${recipe.label}` : portions === 2 ? `Shared ${recipe.label}` : recipe.label;

  // Consume ingredients cleanly (preferring `executeCookRecipe` only for inventory bookkeeping without pre-eating the meal).
  const actor = game.world.characters[actorId];
  const extraNeeded = portions > 1 ? Math.ceil(portions / 2) : 1;
  let consumed = false;
  if (actor) {
    for (const id of effectiveIds) {
      const qty = actor.inventory[id] ?? 0;
      if (qty > 0) {
        game.give(actorId, id, -Math.min(qty, extraNeeded));
        consumed = true;
      }
    }
    if (!consumed && (actor.inventory.groceries ?? 0) > 0) {
      game.give(actorId, 'groceries', -Math.min(actor.inventory.groceries, extraNeeded));
      consumed = true;
    }
  }
  if (!consumed) {
    // Also check Home Fridge/Pantry via `executeCookRecipe` (if available) as a last resort before free fallback.
    const outcome = executeCookRecipe(game, actorId, recipe, evalQ.score, 'freestyle', { skipAdvance: true });
    if (outcome.ok) {
      const summary: PlatedMealSummary = {
        title: baseTitle,
        foodGain,
        funGain,
        energyGain: evalQ.energyGain,
        score: evalQ.score,
        tierLabel: evalQ.tierLabel,
        qualityKind: evalQ.qualityKind,
        rawRisk: evalQ.rawRisk,
        portions,
        servingsLeft: portions,
        bitesLeft: 3,
      };
      writeState(game, { ...cur, stage: 'plate', holdingCleanPlate: false, platedMeal: summary });
      return {
        ok: true,
        ateFromPan,
        summary,
        notice: `${ateFromPan ? 'Serving from pan: ' : 'Plated '}${summary.title} (${summary.tierLabel}${summary.rawRisk ? ' · raw illness risk!' : ''}).`,
      };
    }
  }

  const extraDishes = cur.cookingStyle === 'sloppy' ? Math.max(1, Math.min(2, cur.extraDirtyDishes ?? 1)) : 0;
  const totalAdded = (portions === 4 ? 2 : 1) + extraDishes;
  game.addStats(actorId, { 'skill.cooking': portions === 4 ? 3.5 : portions === 2 ? 2.8 : 2.2 });
  game.emit('kitchen.dishes', { place: cur.placeId, delta: totalAdded });
  appendCookwareDirtyDishes(game, cur, totalAdded);
  syncEncumbrance(game, actorId);

  const summary: PlatedMealSummary = {
    title: baseTitle,
    foodGain,
    funGain,
    energyGain: evalQ.energyGain,
    score: evalQ.score,
    tierLabel: evalQ.tierLabel,
    qualityKind: evalQ.qualityKind,
    rawRisk: evalQ.rawRisk,
    portions,
    servingsLeft: portions,
    bitesLeft: 3,
  };

  writeState(game, {
    ...effectiveCur,
    stage: 'plate',
    holdingCleanPlate: false,
    platedMeal: summary,
    ...(sloppyCaption ? { roleplayCaption: sloppyCaption } : {}),
  });
  const riskTag = summary.rawRisk ? ' · raw illness risk!' : '';
  const panTag = ateFromPan ? ' · straight from the pan' : '';
  return { ok: true, ateFromPan, summary, notice: `Plated ${summary.title} (${summary.tierLabel}, +${summary.foodGain} food${riskTag}${panTag}).` };
}

/** Carry the plated meal to the dining/trestle/mess table and begin animated seated eating. */
export function carryPlateToTable(game: Game, actorId: Id = game.player.id): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur || !cur.platedMeal) return null;
  const labels = kitchenEraLabelsOf(game.world);
  const next: KitchenLiveState = {
    ...cur,
    stage: 'eat',
    platedMeal: { ...cur.platedMeal, bitesLeft: Math.max(1, cur.platedMeal.bitesLeft || 3) },
  };
  writeState(game, next);
  if (actorId === game.player.id) {
    const keepFpv = Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'couch',
      stationId: `${cur.placeId}:table`,
      label: labels.table,
      placeId: cur.placeId,
      focusCamera: true,
      ...(keepFpv ? { firstPerson: true } : {}),
      steps: [
        { id: 'sit', label: `Carry to ${labels.table}`, clip: 'carry-tray', propKind: 'plate-utensil', foley: 'clink', vfx: 'steam', minutes: 1 },
        { id: 'eat', label: `Eat ${cur.platedMeal.title}`, clip: 'eat-utensil', propKind: 'plate-utensil', foley: 'clink', vfx: 'none', minutes: 8 },
      ],
    });
  }
  return next;
}

function applyRawIllnessCheck(game: Game, actorId: Id, meal: PlatedMealSummary): boolean {
  if (!meal.rawRisk || meal.illnessTriggered) return false;
  if (game.option('health.spoilage') === false) return false;
  const roll = diceFor(game, `raw-meal:${game.world.time}:${actorId}`).next();
  if (roll >= 0.55) return false;
  triggerSpoiledFoodReaction(game, actorId, `undercooked ${meal.title}`);
  if (game.content.conditions.has('upset-stomach') && !game.hasCondition(actorId, 'upset-stomach')) {
    game.addCondition(actorId, 'upset-stomach', 6);
  }
  return true;
}

/** Take one animated bite at the table, applying proportional food/joy and checking raw food illness on bite 1. */
export function takePlatedBite(
  game: Game,
  actorId: Id = game.player.id,
): { ok: boolean; done: boolean; sick: boolean; bitesLeft: number; notice: string } {
  const cur = kitchenLiveOf(game.world, actorId);
  const meal = cur?.platedMeal;
  if (!cur || !meal) return { ok: false, done: true, sick: false, bitesLeft: 0, notice: 'No plated meal.' };

  const bitesNow = Math.max(1, meal.bitesLeft);
  const foodSlice = round1(meal.foodGain / 3);
  const funSlice = round1(meal.funGain / 3);
  const energySlice = round1(meal.energyGain / 3);
  game.addStats(actorId, {
    'need.food': foodSlice,
    'need.fun': funSlice,
    ...(energySlice !== 0 ? { 'need.energy': energySlice } : {}),
  });

  const sick = applyRawIllnessCheck(game, actorId, meal);
  const bitesLeft = bitesNow - 1;
  const illnessTriggered = meal.illnessTriggered || sick;

  if (bitesLeft <= 0) {
    const servingsLeft = Math.max(0, meal.servingsLeft - 1);
    if (servingsLeft <= 0) {
      clearState(game, actorId);
      cancelLiveInteraction(game, actorId);
      return {
        ok: true,
        done: true,
        sick,
        bitesLeft: 0,
        notice: sick ? `Finished ${meal.title}, but the undercooked food upset your stomach!` : `Finished ${meal.title} (${meal.tierLabel}).`,
      };
    }
    writeState(game, {
      ...cur,
      platedMeal: { ...meal, bitesLeft: 3, servingsLeft, ...(illnessTriggered ? { illnessTriggered: true } : {}) },
    });
    return {
      ok: true,
      done: false,
      sick,
      bitesLeft: 3,
      notice: `Finished a serving! ${servingsLeft} serving(s) left to share or store.`,
    };
  }

  writeState(game, {
    ...cur,
    platedMeal: { ...meal, bitesLeft, ...(illnessTriggered ? { illnessTriggered: true } : {}) },
  });
  return {
    ok: true,
    done: false,
    sick,
    bitesLeft,
    notice: sick
      ? `Ugh — undercooked ${meal.title} made your stomach turn! (${bitesLeft} bite(s) left)`
      : `Took a bite of ${meal.title} (+${foodSlice} food, ${funSlice >= 0 ? '+' : ''}${funSlice} fun · ${bitesLeft} left).`,
  };
}

/**
 * Share extra servings of a bigger meal (`portions: 2 | 4`) with present adult NPCs
 * (boosting affection, familiarity & social need) and store any leftover servings in Home Fridge.
 */
export function sharePlatedMeal(
  game: Game,
  actorId: Id = game.player.id,
): { ok: boolean; sharedWith: string[]; leftoversStored: number; notice: string } {
  const cur = kitchenLiveOf(game.world, actorId);
  const meal = cur?.platedMeal;
  if (!cur || !meal || meal.servingsLeft <= 1) {
    return { ok: false, sharedWith: [], leftoversStored: 0, notice: 'Cook a Share (×2) or Feast (×4) meal to share servings.' };
  }

  const spare = meal.servingsLeft - 1;
  const guests = Object.values(game.world.characters)
    .filter((c) => c.id !== actorId && c.location === cur.placeId && (c.age ?? ADULT_AGE) >= ADULT_AGE)
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, spare);

  const sharedWith: string[] = [];
  for (const guest of guests) {
    game.addStats(guest.id, { 'need.food': meal.foodGain, 'need.fun': meal.funGain });
    const affBoost = meal.qualityKind === 'spiced-feast' ? 5 : meal.qualityKind === 'raw' || meal.qualityKind === 'burnt' ? -2 : 3;
    game.relate(actorId, guest.id, { affection: affBoost, familiarity: 3 });
    game.addStats(actorId, { 'need.social': 8, 'need.fun': 4 });
    sharedWith.push(guest.name);
  }

  const leftoversStored = spare - guests.length;
  if (leftoversStored > 0) {
    const ch = game.world.characters[actorId];
    if (ch?.homeId && ch.location === ch.homeId && game.content.items.has('leftover-meal')) {
      const fridgeId = homeContainerId(ch.homeId, 'fridge');
      game.emit('storage.adjust', { container: fridgeId, item: 'leftover-meal', delta: leftoversStored });
    } else if (game.content.items.has('leftover-meal')) {
      game.give(actorId, 'leftover-meal', leftoversStored);
    }
  }

  const updated: PlatedMealSummary = {
    ...meal,
    servingsLeft: 1,
    sharedWith: [...(meal.sharedWith ?? []), ...sharedWith],
  };
  writeState(game, { ...cur, platedMeal: updated });

  const parts: string[] = [];
  if (sharedWith.length) parts.push(`Shared with ${sharedWith.join(', ')}`);
  if (leftoversStored > 0) parts.push(`saved ${leftoversStored} leftover(s)`);
  return { ok: true, sharedWith, leftoversStored, notice: `${parts.join(' and ')}!` };
}

/** Finish eating the plated meal in one step, granting all remaining food/joy + raw illness check. */
export function eatPlatedMeal(game: Game, actorId: Id = game.player.id): { ok: boolean; sick: boolean; notice: string } {
  const cur = kitchenLiveOf(game.world, actorId);
  const meal = cur?.platedMeal;
  let sick = false;
  if (meal) {
    const frac = Math.max(1, meal.bitesLeft) / 3;
    game.addStats(actorId, {
      'need.food': round1(meal.foodGain * frac),
      'need.fun': round1(meal.funGain * frac),
      ...(meal.energyGain !== 0 ? { 'need.energy': round1(meal.energyGain * frac) } : {}),
    });
    sick = applyRawIllnessCheck(game, actorId, meal);
  }
  clearState(game, actorId);
  cancelLiveInteraction(game, actorId);
  return {
    ok: true,
    sick,
    notice: sick
      ? `Ugh — undercooked ${meal?.title ?? 'meal'} upset your stomach!`
      : meal
        ? `Enjoyed ${meal.title} (${meal.tierLabel})!`
        : 'Finished meal.',
  };
}

/** Cancel active kitchen session and prune flags back to zero bytes. */
export function cancelKitchenLive(game: Game, actorId: Id = game.player.id): void {
  clearState(game, actorId);
  cancelLiveInteraction(game, actorId);
}

/** Deterministic NPC kitchen step using `diceFor` (zero `game.rng` mutation). */
export function npcCookKitchenStep(game: Game, npcId: Id): KitchenStage | null {
  const npc = game.world.characters[npcId];
  if (!npc || npc.isPlayer || npcId === game.player.id) return null;
  const cur = kitchenLiveOf(game.world, npcId);
  const d = diceFor(game, `npc-kitchen:${Math.floor(game.world.time / 30)}:${npcId}`);

  if (!cur) {
    const s = openFridgeLive(game, npcId, npc.location);
    const items = fridgeShelvesOf(game, npcId);
    if (items.length > 0) toggleFridgePick(game, npcId, items[Math.floor(d.next() * items.length)]!.itemId);
    return s.stage;
  }
  if (cur.stage === 'fridge') {
    startKitchenPrep(game, npcId);
    return 'prep';
  }
  if (cur.stage === 'prep') {
    stepKitchenPrep(game, npcId, 'chop');
    startKitchenStove(game, npcId);
    return 'stove';
  }
  if (cur.stage === 'stove') {
    stepKitchenStove(game, npcId, 'stir');
    const plated = plateKitchenMeal(game, npcId);
    if (!plated.ok) {
      cancelKitchenLive(game, npcId);
      return null;
    }
    return 'plate';
  }
  if (cur.stage === 'plate') {
    carryPlateToTable(game, npcId);
    return 'eat';
  }
  eatPlatedMeal(game, npcId);
  return null;
}

export interface KitchenReachInfo {
  actorHeightM: number;
  elbowM: number;
  surfaceHeightM: number;
  needsStepStool: boolean;
  hasStepStool: boolean;
  usingStepStool: boolean;
  blockedHighReach: boolean;
  liftM: number;
  note: string;
}

/**
 * Physical counter-height reach check for regular, chibi, tall/giant, and multi-species characters.
 * Short/chibi bipeds automatically use a tucked-away home Step-Stool at home or a carried Folding Step-Stool when visiting.
 * Zero `game.rng` mutation.
 */
export function kitchenReachOf(
  game: Game,
  actorId: Id = game.player.id,
  opts?: { surfaceHeightM?: number; isChibiView?: boolean },
): KitchenReachInfo {
  const ch = game.world.characters[actorId];
  const profile = occupantProfileForCharacter(game, actorId);
  const actorHeightM = opts?.isChibiView && profile.heightM >= 1.35 ? 1.12 : profile.heightM;
  const elbowM = Math.round(actorHeightM * 0.62 * 100) / 100;
  const surfaceHeightM = Math.round((opts?.surfaceHeightM ?? 0.91) * 100) / 100;
  const needsStepStool = elbowM < surfaceHeightM - 0.08 && profile.bodyPlan === 'biped';
  const atHome = Boolean(ch?.homeId && ch.location === ch.homeId);
  const hasStepStool = atHome || (actorId ? game.has(actorId, 'folding-step-stool') > 0 : false);
  const usingStepStool = needsStepStool && hasStepStool;
  const blockedHighReach = needsStepStool && !hasStepStool;
  const liftM = usingStepStool ? Math.round(Math.min(0.32, Math.max(0.18, surfaceHeightM - elbowM)) * 100) / 100 : 0;

  let note = 'Comfortable counter reach';
  if (usingStepStool) note = `Standing on Step-Stool (+${liftM.toFixed(2)}m)`;
  else if (blockedHighReach) note = 'Counter high — use low shelves or get a Step-Stool (€22)';
  else if (profile.bodyPlan === 'quadruped') note = 'Generous flank clearance at counter';
  else if (profile.bodyPlan === 'serpentine') note = 'Low-threshold reach fit';
  else if (actorHeightM >= 2.05) note = 'Tall posture — easy top-shelf reach';

  return {
    actorHeightM,
    elbowM,
    surfaceHeightM,
    needsStepStool,
    hasStepStool,
    usingStepStool,
    blockedHighReach,
    liftM,
    note,
  };
}

/** Acquire a portable Folding Step-Stool (buy for €22, or craft from 1 wood/plank). */
export function acquireStepStool(game: Game, actorId: Id = game.player.id): { ok: boolean; message: string } {
  if (game.has(actorId, 'folding-step-stool') > 0) {
    return { ok: true, message: 'You already have a Folding Step-Stool.' };
  }
  const ch = game.world.characters[actorId];
  if (!ch) return { ok: false, message: 'Character not found.' };
  const money = game.stat(actorId, MONEY);
  if (money >= 22) {
    pay(game, actorId, -22, { with: 'Hardware Shop', category: 'shopping', note: 'Folding Step-Stool' });
    game.give(actorId, 'folding-step-stool', 1);
    return { ok: true, message: 'Bought a Folding Step-Stool (€22).' };
  }
  for (const mat of ['plank', 'wood', 'timber', 'mat.wood']) {
    if (game.has(actorId, mat) > 0) {
      game.give(actorId, mat, -1);
      game.give(actorId, 'folding-step-stool', 1);
      return { ok: true, message: 'Crafted a Folding Step-Stool from wood.' };
    }
  }
  return { ok: false, message: 'Need €22 (or 1 wood/plank) for a Folding Step-Stool.' };
}

// ─── Slice 12d-1: Universal Modular Food Storage, Multi-Slot Walk-Away Cooking & Carried Plates ───

function storageRegistryOf(world: World): Record<string, FoodStorageUnit> {
  const raw = world.flags[FOOD_STORAGE_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<string, FoodStorageUnit>;
}

function cookSlotsMapOf(world: World): Record<string, ActiveKitchenCookSlot> {
  const raw = world.flags[KITCHEN_COOK_SLOTS_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<string, ActiveKitchenCookSlot>;
}

function dishwareMapOf(world: World): Record<Id, KitchenDishwareState> {
  const raw = world.flags[KITCHEN_DISHWARE_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<Id, KitchenDishwareState>;
}

function carriedPlatesMapOf(world: World): Record<Id, CarriedPlateState> {
  const raw = world.flags[CARRIED_PLATES_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<Id, CarriedPlateState>;
}

const cookSlotKey = (placeId: Id, slotId: KitchenCookSlotId) => `${placeId}:${slotId}`;

export function cookSlotIdForMethod(method: CookMethod): KitchenCookSlotId {
  if (method === 'oven') return 'oven';
  if (method === 'saucepan') return 'saucepan';
  if (method === 'kettle' || method === 'microwave' || method === 'cold-plate') return 'appliance';
  return 'skillet';
}

/** Register an extra modular food storage unit (extra Fridge, Freezer, Pantry, Cellar, or modded container). */
export function registerFoodStorageUnit(game: Game, unit: FoodStorageUnit): void {
  game.emit('world.kitchen.storage.register', { unit });
}

/** List all available food storage units for an actor at a place (Pockets + default Home units + registered extras). */
export function foodStorageUnitsOf(game: Game, actorId: Id = game.player.id, placeId?: Id): FoodStorageUnit[] {
  const ch = game.world.characters[actorId];
  const loc = placeId ?? ch?.location ?? game.player.location;
  const kit = String(game.world.flags.worldKit ?? '');
  const era = resolveWorldProfile(game.world).eraFamily;
  const primitiveOrMedieval = kit === 'primitive' || era === 'medieval' || era === 'arcane';
  const hasFreezer = !primitiveOrMedieval && era !== 'industrial';

  const units: FoodStorageUnit[] = [
    {
      id: `pockets:${actorId}`,
      placeId: loc,
      kind: 'pockets',
      label: 'In Your Pockets',
      containerId: 'person',
      isCold: false,
      defaultHome: true,
    },
  ];
  if (ch?.homeId && loc === ch.homeId) {
    units.push({
      id: `home:fridge:${ch.homeId}`,
      placeId: loc,
      kind: primitiveOrMedieval ? 'larder' : 'fridge',
      label: primitiveOrMedieval ? 'Cold Larder' : era === 'scifi' ? 'Cold-Locker' : 'Fridge',
      containerId: homeContainerId(ch.homeId, 'fridge'),
      isCold: true,
      defaultHome: true,
    });
    units.push({
      id: `home:pantry:${ch.homeId}`,
      placeId: loc,
      kind: 'pantry',
      label: primitiveOrMedieval ? 'Root Bin & Shelves' : 'Pantry & Cupboard',
      containerId: homeContainerId(ch.homeId, 'pantry'),
      isCold: false,
      defaultHome: true,
    });
    if (hasFreezer) {
      units.push({
        id: `home:freezer:${ch.homeId}`,
        placeId: loc,
        kind: 'freezer',
        label: 'Freezer',
        containerId: homeContainerId(ch.homeId, 'freezer'),
        isCold: true,
        defaultHome: true,
      });
    }
  }
  const extras = Object.values(storageRegistryOf(game.world))
    .filter((u) => u.placeId === loc)
    .sort((a, b) => a.label.localeCompare(b.label));
  units.push(...extras);
  return units;
}

/** Grouped food inventory across every modular storage unit available to the actor. */
export function foodSourcesGroupedOf(game: Game, actorId: Id = game.player.id, placeId?: Id): FoodStorageGroup[] {
  const ch = game.world.characters[actorId];
  if (!ch) return [];
  const units = foodStorageUnitsOf(game, actorId, placeId);
  return units.map((unit) => {
    const rawMap = unit.kind === 'pockets' ? ch.inventory : containerContents(game, unit.containerId);
    const shelf: FridgeShelfItem['shelf'] = unit.kind === 'pockets' ? 'pockets' : unit.isCold ? 'cold' : 'pantry';
    const items: FridgeShelfItem[] = [];
    for (const [itemId, qty] of Object.entries(rawMap)) {
      if (qty <= 0) continue;
      const def = game.content.items.get(itemId);
      if (!def || !isCookableOrFood(itemId, def)) continue;
      const fresh = freshnessOf(game, unit.containerId, itemId);
      if (fresh.state === 'spoiled') continue;
      const colors = kitchenItemColors(itemId);
      items.push({
        itemId,
        label: def.label,
        qty,
        shelf,
        freshnessState: fresh.state,
        readyToEat: isReadyToEatItem(def),
        colorHex: colors.colorHex,
        accentHex: colors.accentHex,
      });
    }
    items.sort((a, b) => a.label.localeCompare(b.label));
    return { unit, items };
  });
}

const COOKING_STYLE_LABELS: Readonly<Record<CookingStyle, string>> = {
  'mise-en-place': 'Mise en Place',
  everyday: 'Everyday',
  sloppy: 'Sloppy & Unfocused',
};

/**
 * Roleplay cooking style suggestion from character traits, cooking skill, and energy.
 * Zero `game.rng` mutation — purely deterministic from current character state.
 */
export function suggestCookingStyleFor(game: Game, actorId: Id = game.player.id): CookingStyleSuggestion {
  const actor = game.world.characters[actorId];
  const traits = new Set((actor?.traits ?? []).map((t) => String(t).toLowerCase()));
  const cooking = game.stat(actorId, 'skill.cooking') ?? 0;
  const energy = game.stat(actorId, 'need.energy') ?? 65;

  const neatHit = ['neat', 'organized', 'perfectionist', 'focused', 'calm', 'methodical'].find((t) => traits.has(t));
  const messyHit = ['messy', 'sloppy', 'chaotic', 'impulsive', 'distracted', 'absent-minded'].find((t) => traits.has(t));

  if (neatHit) {
    return { style: 'mise-en-place', label: COOKING_STYLE_LABELS['mise-en-place'], reason: `Trait (${neatHit}) prefers everything prepped first` };
  }
  if (messyHit) {
    return { style: 'sloppy', label: COOKING_STYLE_LABELS.sloppy, reason: `Trait (${messyHit}) wings it mid-cook` };
  }
  if (energy < 35) {
    return { style: 'sloppy', label: COOKING_STYLE_LABELS.sloppy, reason: 'Low energy / unfocused right now' };
  }
  if (cooking >= 35 && energy >= 45) {
    return { style: 'mise-en-place', label: COOKING_STYLE_LABELS['mise-en-place'], reason: 'Skilled & focused cook' };
  }
  if (cooking < 12 && energy < 60) {
    return { style: 'sloppy', label: COOKING_STYLE_LABELS.sloppy, reason: 'Novice cook, still finding the rhythm' };
  }
  return { style: 'everyday', label: COOKING_STYLE_LABELS.everyday, reason: 'Balanced everyday pace' };
}

/** Override cooking style for roleplay inside the Cook menu (`world.kitchen.style`, `noise: true`). */
export function setKitchenCookingStyle(game: Game, actorId: Id = game.player.id, style: CookingStyle): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId) ?? openKitchenPickerLive(game, actorId);
  game.emit('world.kitchen.style', { actorId, style });
  return { ...cur, cookingStyle: style, styleOverridden: true };
}

/** Open the compact "What would you like to cook?" planner WITHOUT moving the character or spawning props. */
export function openKitchenPickerLive(game: Game, actorId: Id = game.player.id, placeId?: Id): KitchenLiveState {
  const actor = game.world.characters[actorId];
  const loc = placeId ?? actor?.location ?? game.player.location;
  const prev = kitchenLiveOf(game.world, actorId);
  const suggested = suggestCookingStyleFor(game, actorId).style;
  const state: KitchenLiveState = {
    actorId,
    placeId: loc,
    stage: 'picker',
    pickedItems: prev ? [...prev.pickedItems] : [],
    ...(prev?.recipeId ? { recipeId: prev.recipeId } : {}),
    ...(prev?.recipeTitle ? { recipeTitle: prev.recipeTitle } : {}),
    ...(prev?.selectedStorageId ? { selectedStorageId: prev.selectedStorageId } : {}),
    ...(prev?.holdingCleanPlate ? { holdingCleanPlate: prev.holdingCleanPlate } : {}),
    cookingStyle: prev?.styleOverridden && prev.cookingStyle ? prev.cookingStyle : suggested,
    ...(prev?.styleOverridden ? { styleOverridden: true } : {}),
    portions: prev?.portions ?? 1,
    ...(prev?.prepMethod ? { prepMethod: prev.prepMethod } : {}),
    ...(prev?.cookMethod ? { cookMethod: prev.cookMethod } : {}),
    heatPct: 0,
    donenessPct: 0,
    chopsDone: 0,
    seasoningIds: [],
    qualityScore: 58,
    startedAt: game.world.time,
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-prep',
      stationId: `${loc}:picker`,
      label: 'What would you like to cook?',
      placeId: loc,
      focusCamera: false,
    });
  }
  return state;
}

function buildGatherStepsFor(game: Game, actorId: Id, placeId: Id, pickedItems: readonly Id[]): GatherTripStep[] {
  const groups = foodSourcesGroupedOf(game, actorId, placeId);
  const wanted = new Set(pickedItems);
  const steps: GatherTripStep[] = [];
  for (const g of groups) {
    if (g.unit.kind === 'pockets') continue;
    const found = g.items.filter((i) => wanted.has(i.itemId)).map((i) => i.itemId);
    if (found.length === 0) continue;
    steps.push({
      unitId: g.unit.id,
      unitKind: g.unit.kind,
      label: g.unit.label,
      itemIds: found,
      isCold: g.unit.isCold,
      done: false,
    });
  }
  // Cold storage (Fridge/Freezer) first, then Pantry/Cupboard/dry units
  steps.sort((a, b) => Number(b.isCold) - Number(a.isCold));
  return steps;
}

function syncLiveStationForGatherStep(game: Game, actorId: Id, placeId: Id, step: GatherTripStep): void {
  if (actorId !== game.player.id) return;
  const keepFpv = Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
  startLiveInteraction(game, {
    actorId,
    stationKind: step.isCold ? 'kitchen-fridge' : 'kitchen-prep',
    stationId: `${placeId}:gather:${step.unitId}`,
    label: `Gathering from ${step.label}`,
    placeId,
    focusCamera: true,
    ...(keepFpv ? { firstPerson: true } : {}),
  });
}

function finishGatherIntoActiveStage(game: Game, actorId: Id, cur: KitchenLiveState): KitchenLiveState {
  const style: CookingStyle = cur.cookingStyle ?? 'everyday';
  const prepMethod = cur.gatherTargetPrepMethod ?? cur.prepMethod;
  const cookMethod = cur.gatherTargetCookMethod ?? cur.cookMethod ?? 'skillet';
  const miseEnPlaceReady = style === 'mise-en-place';
  const bonus = miseEnPlaceReady && !cur.miseEnPlaceReady ? 6 : 0;
  const updated: KitchenLiveState = {
    ...cur,
    gatherSteps: (cur.gatherSteps ?? []).map((s) => ({ ...s, done: true })),
    ...(miseEnPlaceReady ? { miseEnPlaceReady: true } : {}),
    qualityScore: Math.min(100, cur.qualityScore + bonus),
    roleplayCaption: miseEnPlaceReady ? 'Ingredients arranged neatly — ready!' : 'Everything gathered on the counter.',
  };
  writeState(game, updated);
  const recPrep = recommendedPrepMethodsFor(game, cur.pickedItems);
  const shouldPrep = cookMethod === 'cold-plate' || Boolean(prepMethod) || (miseEnPlaceReady && recPrep.length > 0);
  if (shouldPrep) {
    return startKitchenPrep(game, actorId, prepMethod ?? (cookMethod === 'cold-plate' ? 'cold-plate' : recPrep[0])) ?? updated;
  }
  return startKitchenStove(game, actorId, cookMethod) ?? updated;
}

/**
 * Start the roleplay cooking flow from the planner menu:
 * - `sloppy`: jumps straight to the stove/pan with mess & mid-cook dashes queued.
 * - `mise-en-place` / `everyday`: walks per-storage (cold first, then dry) to gather items onto the counter.
 */
export function startKitchenGatherAndCook(
  game: Game,
  actorId: Id = game.player.id,
  opts?: { skipGather?: boolean; prepMethod?: PrepMethod; cookMethod?: CookMethod },
): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId) ?? openKitchenPickerLive(game, actorId);
  const style: CookingStyle = cur.cookingStyle ?? suggestCookingStyleFor(game, actorId).style;
  let picked = [...cur.pickedItems];
  if (picked.length === 0) {
    const first = fridgeShelvesOf(game, actorId)[0];
    if (first) picked = [first.itemId];
  }
  const cookMethod: CookMethod = opts?.cookMethod ?? cur.cookMethod ?? 'skillet';
  const prepMethod = opts?.prepMethod ?? cur.prepMethod;
  const steps = buildGatherStepsFor(game, actorId, cur.placeId, picked);

  game.emit('world.kitchen.gather', {
    actorId,
    style,
    pickedItems: picked,
    steps,
    skipGather: Boolean(opts?.skipGather),
    ...(prepMethod ? { prepMethod } : {}),
    cookMethod,
  });

  const next = kitchenLiveOf(game.world, actorId);
  if (!next) return null;

  if (style === 'sloppy') {
    if (cookMethod === 'cold-plate') return startKitchenPrep(game, actorId, 'cold-plate');
    return startKitchenStove(game, actorId, cookMethod);
  }
  if (opts?.skipGather || steps.length === 0) {
    return finishGatherIntoActiveStage(game, actorId, next);
  }
  syncLiveStationForGatherStep(game, actorId, next.placeId, steps[0]!);
  return next;
}

/** Advance to the next storage gather trip, or skip straight to the counter/stove. */
export function advanceKitchenGatherStep(game: Game, actorId: Id = game.player.id, opts?: { skipAll?: boolean }): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur || cur.stage !== 'gather') return cur;
  const steps = cur.gatherSteps ?? [];
  const nextIdx = (cur.gatherIndex ?? 0) + 1;
  game.emit('world.kitchen.gather.step', { actorId, skipAll: Boolean(opts?.skipAll) });
  const updated = kitchenLiveOf(game.world, actorId);
  if (!updated) return null;
  if (opts?.skipAll || nextIdx >= steps.length) {
    return finishGatherIntoActiveStage(game, actorId, updated);
  }
  syncLiveStationForGatherStep(game, actorId, updated.placeId, steps[nextIdx]!);
  return updated;
}

/** Finish a sloppy mid-cook dash and return to the live burner. */
export function resolveMidCookDash(game: Game, actorId: Id = game.player.id): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur || !cur.midCookDash?.active) return cur;
  game.emit('world.kitchen.dash.resolve', { actorId });
  if (actorId === game.player.id && cur.stage === 'stove') {
    const keepFpv = Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
    const activeSpec = cookMethodsForWorld(game.world).find((m) => m.id === (cur.cookMethod ?? 'skillet'));
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-stove',
      stationId: `${cur.placeId}:stove`,
      label: activeSpec?.label ?? kitchenEraLabelsOf(game.world).stove,
      placeId: cur.placeId,
      focusCamera: true,
      ...(keepFpv ? { firstPerson: true } : {}),
    });
  }
  return kitchenLiveOf(game.world, actorId);
}

/** Shut an ajar fridge door left open during a sloppy dash. */
export function closeAjarFridge(game: Game, actorId: Id = game.player.id): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur || !cur.fridgeLeftAjar) return cur;
  game.emit('world.kitchen.fridge.close', { actorId });
  return kitchenLiveOf(game.world, actorId);
}

/** Walk a carried plate straight to the dining table (or a clicked chair), sit down, and eat in-world. */
export function carryWalkedPlateToTable(game: Game, actorId: Id = game.player.id, target?: { x?: number; z?: number }): KitchenLiveState | null {
  const cp = carriedPlateOf(game.world, actorId);
  if (!cp) return null;
  game.emit('world.kitchen.carry.table', { actorId });
  const loc = game.world.characters[actorId]?.location ?? cp.originPlaceId;
  const labels = kitchenEraLabelsOf(game.world);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'couch',
      stationId: `${loc}:table`,
      label: labels.table,
      placeId: loc,
      focusCamera: true,
      ...(target?.x !== undefined ? { x: target.x } : {}),
      ...(target?.z !== undefined ? { z: target.z } : {}),
      steps: [
        { id: 'sit', label: `Carry to ${labels.table}`, clip: 'carry-tray', propKind: 'plate-utensil', foley: 'clink', vfx: 'steam', minutes: 1 },
        { id: 'eat', label: `Eat ${cp.meal.title}`, clip: 'eat-utensil', propKind: 'plate-utensil', foley: 'clink', vfx: 'none', minutes: 8 },
      ],
    });
  }
  return kitchenLiveOf(game.world, actorId);
}

/** Focus a storage unit inside the picker; ONLY Fridge/Freezer walks to & opens the hollow Fridge. */
export function focusFoodStorageLive(game: Game, actorId: Id, unitId: string): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId) ?? openKitchenPickerLive(game, actorId);
  const unit = foodStorageUnitsOf(game, actorId, cur.placeId).find((u) => u.id === unitId);
  const shouldOpenCold = Boolean(unit && (unit.kind === 'fridge' || unit.kind === 'freezer'));
  const next: KitchenLiveState = {
    ...cur,
    selectedStorageId: unitId,
    stage: shouldOpenCold ? 'fridge' : 'picker',
  };
  writeState(game, next);
  if (actorId === game.player.id) {
    const keepFpv = Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
    startLiveInteraction(game, {
      actorId,
      stationKind: shouldOpenCold ? 'kitchen-fridge' : 'kitchen-prep',
      stationId: `${cur.placeId}:${shouldOpenCold ? 'fridge' : 'picker'}`,
      label: unit?.label ?? 'Where & What to Cook',
      placeId: cur.placeId,
      focusCamera: true,
      ...(keepFpv ? { firstPerson: true } : {}),
    });
  }
  return next;
}

/** List all active parked cooking slots at a kitchen place (up to 4 concurrent). */
export function activeCookSlotsAt(world: World, placeId: Id): ActiveKitchenCookSlot[] {
  return Object.values(cookSlotsMapOf(world))
    .filter((s) => s.placeId === placeId)
    .sort((a, b) => a.startedAt - b.startedAt);
}

/** Walk away from the kitchen without cancelling heated cooking — parks the active pot/oven in its persistent slot! */
export function walkAwayFromKitchen(game: Game, actorId: Id = game.player.id): { parked: boolean; slot?: ActiveKitchenCookSlot } {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) {
    cancelLiveInteraction(game, actorId);
    return { parked: false };
  }
  const cm: CookMethod = cur.cookMethod ?? 'skillet';
  if (cur.stage === 'stove' && cm !== 'cold-plate') {
    const slotId = cookSlotIdForMethod(cm);
    const spec = cookMethodsForWorld(game.world).find((m) => m.id === cm);
    const recLabel = cur.recipeTitle ?? (spec?.shortLabel ? `${spec.shortLabel} Meal` : 'Dish');
    const slot: ActiveKitchenCookSlot = {
      slotId,
      placeId: cur.placeId,
      ownerId: actorId,
      title: recLabel,
      cookMethod: cm,
      pickedItems: [...cur.pickedItems],
      ...(cur.recipeId ? { recipeId: cur.recipeId } : {}),
      portions: cur.portions ?? 1,
      burnerLevel: cur.burnerLevel ?? 'med',
      heatPct: Math.round(cur.heatPct),
      donenessPct: Math.round(cur.donenessPct),
      seasoningIds: [...cur.seasoningIds],
      qualityScore: Math.round(cur.qualityScore),
      ...(cur.ovenDoorOpen !== undefined ? { ovenDoorOpen: cur.ovenDoorOpen } : {}),
      ...(cur.panScorched ? { panScorched: true } : {}),
      startedAt: cur.startedAt,
    };
    game.emit('world.kitchen.slot.set', { key: cookSlotKey(cur.placeId, slotId), slot });
    clearState(game, actorId);
    cancelLiveInteraction(game, actorId);
    return { parked: true, slot };
  }
  clearState(game, actorId);
  cancelLiveInteraction(game, actorId);
  return { parked: false };
}

/** Resume a parked cooking slot right back onto its live station. */
export function resumeKitchenCookSlot(game: Game, actorId: Id, placeId: Id, slotId: KitchenCookSlotId): KitchenLiveState | null {
  const key = cookSlotKey(placeId, slotId);
  const slot = cookSlotsMapOf(game.world)[key];
  if (!slot) return null;
  const activeSpec = cookMethodsForWorld(game.world).find((m) => m.id === slot.cookMethod);
  const next: KitchenLiveState = {
    actorId,
    placeId: slot.placeId,
    stage: 'stove',
    pickedItems: [...slot.pickedItems],
    ...(slot.recipeId ? { recipeId: slot.recipeId } : {}),
    recipeTitle: slot.title,
    portions: slot.portions,
    cookMethod: slot.cookMethod,
    burnerLevel: slot.burnerLevel,
    heatPct: slot.heatPct,
    donenessPct: slot.donenessPct,
    chopsDone: 0,
    seasoningIds: [...slot.seasoningIds],
    qualityScore: slot.qualityScore,
    ...(slot.ovenDoorOpen !== undefined ? { ovenDoorOpen: slot.ovenDoorOpen } : {}),
    ...(slot.panScorched ? { panScorched: true } : {}),
    startedAt: slot.startedAt,
  };
  game.emit('world.kitchen.slot.clear', { key });
  writeState(game, next);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-stove',
      stationId: `${placeId}:stove`,
      label: activeSpec?.label ?? kitchenEraLabelsOf(game.world).stove,
      placeId,
      focusCamera: true,
    });
  }
  return next;
}

/** Tick ALL parked persistent cook slots at a kitchen place (zero `game.rng` mutation). */
export function tickAllKitchenCookSlots(game: Game, placeId: Id, dtSec = 1.5): { alerts: string[] } {
  const slots = activeCookSlotsAt(game.world, placeId);
  const alerts: string[] = [];
  if (slots.length === 0 || dtSec <= 0) return { alerts };

  const realism = economyRealismOf(game);
  const dt = Math.min(10, dtSec);
  for (const s of slots) {
    let heatPct = s.heatPct;
    let donenessPct = s.donenessPct;
    let qualityScore = s.qualityScore;
    let panScorched = Boolean(s.panScorched);
    const burner = s.burnerLevel;

    if (burner === 'off') {
      heatPct = Math.max(35, heatPct - dt * 5);
    } else if (burner === 'low') {
      donenessPct = Math.min(100, donenessPct + dt * 4.5);
      heatPct = Math.min(74, Math.max(heatPct, 52) + dt * 1.2);
    } else if (realism === 'cozy') {
      // Cozy auto-holds unattended slots safely at Ready!
      donenessPct = Math.min(92, donenessPct + dt * (burner === 'high' ? 11 : 7.5));
      heatPct = Math.min(88, heatPct + dt * 1.5);
      panScorched = false;
    } else {
      const isHardcore = realism === 'hardcore';
      const isHigh = burner === 'high';
      donenessPct = Math.min(100, donenessPct + dt * (isHigh ? 12 : 7.5));
      const overAt = isHigh ? 88 : isHardcore ? 90 : 95;
      if (donenessPct >= overAt) {
        heatPct = Math.min(130, heatPct + dt * (isHigh ? (isHardcore ? 10 : 6.5) : isHardcore ? 7 : 4));
        const scorchAt = isHardcore ? 104 : 108;
        if (heatPct >= scorchAt && !panScorched) {
          panScorched = true;
          qualityScore = Math.max(15, qualityScore - (isHardcore ? 10 : 6));
          alerts.push(`${s.title} is smoking / scorched!`);
        } else if (heatPct >= 98 && s.heatPct < 98) {
          alerts.push(`${s.title} is getting hot — check on it!`);
        }
      }
    }
    if (s.donenessPct < 82 && donenessPct >= 82 && !panScorched) {
      alerts.push(`${s.title} is Golden & Ready!`);
    }

    const nh = Math.round(heatPct);
    const nd = Math.round(donenessPct);
    const nq = Math.round(qualityScore);
    if (
      nh !== Math.round(s.heatPct) ||
      nd !== Math.round(s.donenessPct) ||
      nq !== Math.round(s.qualityScore) ||
      panScorched !== Boolean(s.panScorched)
    ) {
      game.emit('world.kitchen.slot.set', {
        key: cookSlotKey(s.placeId, s.slotId),
        slot: { ...s, heatPct: nh, donenessPct: nd, qualityScore: nq, ...(panScorched ? { panScorched: true } : {}) },
      });
    }
  }
  return { alerts };
}

/** Dishware supply state for a kitchen place (defaults to 6 clean starter plates, `autoGrabPlate: true`). */
export function dishwareStateOf(world: World, placeId: Id): KitchenDishwareState {
  const s = dishwareMapOf(world)[placeId];
  return s ?? { cleanPlates: 6, dryingPlates: 0, dirtyPlates: 0, autoGrabPlate: true };
}

export function setAutoGrabPlate(game: Game, placeId: Id, enabled: boolean): KitchenDishwareState {
  const next: KitchenDishwareState = { ...dishwareStateOf(game.world, placeId), autoGrabPlate: enabled };
  game.emit('world.kitchen.dishware', { placeId, state: next });
  return next;
}

/** Pull 1 clean plate from the cupboard (or drying rack) into the actor's hand. */
export function grabCleanPlate(game: Game, actorId: Id = game.player.id, placeId?: Id): { ok: boolean; notice: string } {
  const cur = kitchenLiveOf(game.world, actorId);
  const loc = placeId ?? cur?.placeId ?? game.player.location;
  const dw = dishwareStateOf(game.world, loc);
  if (cur?.holdingCleanPlate) return { ok: true, notice: 'Already holding a clean plate.' };
  if (dw.cleanPlates > 0) {
    game.emit('world.kitchen.dishware', { placeId: loc, state: { ...dw, cleanPlates: dw.cleanPlates - 1 } });
  } else if (dw.dryingPlates > 0) {
    game.emit('world.kitchen.dishware', { placeId: loc, state: { ...dw, dryingPlates: dw.dryingPlates - 1 } });
  } else {
    return { ok: false, notice: 'No clean plates left — wash one or eat from the pan!' };
  }
  if (cur) writeState(game, { ...cur, holdingCleanPlate: true });
  return { ok: true, notice: 'Grabbed a clean plate from the cupboard.' };
}

export function carriedPlateOf(world: World, actorId: Id = world.playerId): CarriedPlateState | null {
  return carriedPlatesMapOf(world)[actorId] ?? null;
}

/** Pick up the freshly plated meal and walk freely anywhere carrying it in your hands! */
export function pickUpPlatedMealToWalk(game: Game, actorId: Id = game.player.id, ateFromPan = false): CarriedPlateState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur?.platedMeal) return null;
  const carried: CarriedPlateState = {
    actorId,
    originPlaceId: cur.placeId,
    meal: { ...cur.platedMeal, bitesLeft: Math.max(1, cur.platedMeal.bitesLeft || 3) },
    ...(ateFromPan ? { ateFromPan: true } : {}),
  };
  game.emit('world.kitchen.carried.set', { state: carried });
  clearState(game, actorId);
  cancelLiveInteraction(game, actorId);
  return carried;
}

function recordFinishedDirtyPlate(game: Game, placeId: Id): void {
  const dw = dishwareStateOf(game.world, placeId);
  const queue = [...(dw.dirtyQueue ?? [])];
  queue.push({ id: `dish-${game.world.time}-${queue.length + 1}`, label: 'Dinner Plate', grime: 'dirty' });
  game.emit('world.kitchen.dishware', {
    placeId,
    state: { ...dw, dirtyPlates: dw.dirtyPlates + 1, dirtyQueue: queue },
  });
  game.emit('kitchen.dishes', { place: placeId, delta: 1 });
}

function appendCookwareDirtyDishes(game: Game, cur: KitchenLiveState, count: number): void {
  if (count <= 0) return;
  const dw = dishwareStateOf(game.world, cur.placeId);
  const queue = [...(dw.dirtyQueue ?? [])];
  const cm = cur.cookMethod ?? 'skillet';
  for (let i = 0; i < count; i++) {
    let grime: DishGrimeKind = 'dirty';
    let label = 'Prep Bowl';
    if (i === 0 && cur.panScorched) {
      grime = 'burnt';
      label = 'Scorched Pan';
    } else if (i === 0 && (cm === 'skillet' || cm === 'grill-hearth')) {
      grime = 'greasy';
      label = cm === 'grill-hearth' ? 'Greasy Grate' : 'Greasy Skillet';
    } else if (cur.cookingStyle === 'sloppy') {
      grime = 'greasy';
      label = 'Messy Mixing Bowl';
    }
    queue.push({ id: `cook-${game.world.time}-${queue.length + 1}`, label, grime });
  }
  game.emit('world.kitchen.dishware', {
    placeId: cur.placeId,
    state: { ...dw, dirtyPlates: dw.dirtyPlates + count, dirtyQueue: queue },
  });
}

/** True when the kitchen was recently washed spotless and grants +10% cooking quality & joy! */
export function isSparklingKitchen(world: World, placeId: Id): boolean {
  const dw = dishwareStateOf(world, placeId);
  return dw.sparklingUntil !== undefined && world.time <= dw.sparklingUntil && dw.dirtyPlates <= 0 && (dw.dirtyQueue?.length ?? 0) === 0;
}

/** True when the current world era supports a modern/sci-fi dishwasher shortcut. */
export function hasDishwasherInEra(game: Game, _actorId: Id, _placeId: Id): boolean {
  const kit = String(game.world.flags.worldKit ?? '');
  if (kit === 'primitive') return false;
  const era = resolveWorldProfile(game.world).eraFamily;
  return era === 'modern' || era === 'scifi';
}

/** Move air-dried dishes from the drying rack back into the clean cupboard once `dryingReadyAt` passes. */
export function tickDishwareDrying(game: Game, placeId: Id): KitchenDishwareState {
  const dw = dishwareStateOf(game.world, placeId);
  if (dw.dryingPlates > 0 && dw.dryingReadyAt !== undefined && game.world.time >= dw.dryingReadyAt) {
    const next: KitchenDishwareState = {
      ...dw,
      cleanPlates: dw.cleanPlates + dw.dryingPlates,
      dryingPlates: 0,
    };
    delete next.dryingReadyAt;
    game.emit('world.kitchen.dishware', { placeId, state: next });
    return next;
  }
  return dw;
}

/**
 * Start the multi-step in-world dishwashing loop at the real kitchen sink / washbasin.
 * Reconciles legacy `kitchen.dishes` counts with structured `dirtyQueue` grime items.
 */
export function startSinkDishwashLive(game: Game, actorId: Id = game.player.id, placeId?: Id): KitchenLiveState {
  const actor = game.world.characters[actorId];
  const loc = placeId ?? actor?.location ?? game.player.location;
  let dw = tickDishwareDrying(game, loc);
  const legacyCount = Math.max(0, dirtyDishesAt(game, loc));
  const queue = [...(dw.dirtyQueue ?? [])];
  if (legacyCount > queue.length) {
    for (let i = queue.length; i < legacyCount; i++) {
      queue.push({ id: `legacy-${game.world.time}-${i + 1}`, label: 'Dirty Dish', grime: 'dirty' });
    }
    dw = { ...dw, dirtyPlates: Math.max(dw.dirtyPlates, queue.length), dirtyQueue: queue };
    game.emit('world.kitchen.dishware', { placeId: loc, state: dw });
  } else if (queue.length > 0 && dw.dirtyPlates !== queue.length) {
    dw = { ...dw, dirtyPlates: queue.length, dirtyQueue: queue };
    game.emit('world.kitchen.dishware', { placeId: loc, state: dw });
  }

  const dishwasherAvailable = hasDishwasherInEra(game, actorId, loc);
  const kit = String(game.world.flags.worldKit ?? '');
  const era = resolveWorldProfile(game.world).eraFamily;
  const eraBasin = kit === 'primitive' || era === 'medieval' || era === 'arcane';
  const step: DishwashStepId = queue.length > 0 ? 'stack' : dw.dryingPlates > 0 ? 'dry' : 'done';
  const labels = kitchenEraLabelsOf(game.world);
  const state: KitchenLiveState = {
    actorId,
    placeId: loc,
    stage: 'sink',
    pickedItems: [],
    portions: 1,
    heatPct: 0,
    donenessPct: 0,
    chopsDone: 0,
    seasoningIds: [],
    qualityScore: 100,
    sinkState: {
      step,
      waterFilled: false,
      soapAdded: false,
      activeDishIndex: 0,
      washedCount: 0,
      dishwasherAvailable,
      eraBasin,
    },
    roleplayCaption:
      step === 'done'
        ? 'Sink is spotless!'
        : step === 'dry'
          ? 'Plates gleaming in the drying rack.'
          : `${queue.length} dish(es) ready to stack & wash.`,
    startedAt: game.world.time,
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-sink',
      stationId: `${loc}:sink`,
      label: labels.sink,
      placeId: loc,
      focusCamera: true,
    });
  }
  return state;
}

/** Advance one step in the multi-step in-world dishwashing loop (`stack -> water-soap -> soak -> scrub -> rinse -> dry -> done`). */
export function stepSinkDishwashLive(
  game: Game,
  actorId: Id = game.player.id,
  action: SinkWashAction,
): { ok: boolean; done: boolean; notice: string } {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur || cur.stage !== 'sink' || !cur.sinkState) {
    return { ok: false, done: false, notice: 'Open the kitchen sink first.' };
  }
  const loc = cur.placeId;
  const dw = dishwareStateOf(game.world, loc);
  const queue = (dw.dirtyQueue ?? []).map((item) => ({ ...item }));
  const ss: SinkWashLiveState = { ...cur.sinkState };

  const markSpotless = (cleanDelta: number, dryingDelta: number, notice: string, minutes = 0) => {
    if (minutes > 0) game.advance(minutes);
    const nextDw: KitchenDishwareState = {
      ...dw,
      dirtyPlates: 0,
      dirtyQueue: [],
      dryingPlates: Math.max(0, dryingDelta),
      cleanPlates: dw.cleanPlates + Math.max(0, cleanDelta),
      sparklingUntil: game.world.time + 180,
    };
    if (dryingDelta > 0) nextDw.dryingReadyAt = game.world.time + 15;
    else delete nextDw.dryingReadyAt;
    game.emit('world.kitchen.dishware', { placeId: loc, state: nextDw });
    game.emit('kitchen.dishes', { place: loc, set: 0 });
    if (game.hasCondition(actorId, 'cluttered-sink')) game.removeCondition(actorId, 'cluttered-sink');
    game.addStats(actorId, { 'need.hygiene': 3, 'need.fun': 4 });
    writeState(game, {
      ...cur,
      sinkState: { ...ss, step: dryingDelta > 0 ? 'dry' : 'done', washedCount: ss.washedCount + queue.length },
      roleplayCaption: notice,
    });
    return { ok: true, done: dryingDelta === 0, notice };
  };

  if (action === 'dishwasher') {
    if (!ss.dishwasherAvailable) return { ok: false, done: false, notice: 'No dishwasher available in this era — wash in the basin!' };
    const count = queue.length + dw.dryingPlates;
    if (count === 0) return { ok: true, done: true, notice: 'Everything is already spotless.' };
    return markSpotless(count, 0, `Dishwasher cleaned & dried ${count} dish(es) in 2 min! ✨ Sparkling Kitchen (+10% cooking).`, 2);
  }
  if (action === 'quick-wash') {
    const count = queue.length + dw.dryingPlates;
    if (count === 0) return { ok: true, done: true, notice: 'Everything is already spotless.' };
    return markSpotless(count, 0, `Washed & dried ${count} dish(es) — ✨ Sparkling Kitchen (+10% cooking)!`, 5);
  }
  if (action === 'put-away-dry') {
    const moved = dw.dryingPlates;
    const nextDw: KitchenDishwareState = {
      ...dw,
      cleanPlates: dw.cleanPlates + moved,
      dryingPlates: 0,
      ...(queue.length === 0 ? { sparklingUntil: game.world.time + 180 } : {}),
    };
    delete nextDw.dryingReadyAt;
    game.emit('world.kitchen.dishware', { placeId: loc, state: nextDw });
    const notice = moved > 0 ? `Towel-dried & shelved ${moved} plate(s)! ✨ Sparkling Kitchen!` : 'Drying rack is empty.';
    writeState(game, { ...cur, sinkState: { ...ss, step: queue.length > 0 ? 'scrub' : 'done' }, roleplayCaption: notice });
    return { ok: true, done: queue.length === 0, notice };
  }
  if (action === 'stack') {
    const notice = `Stacked ${queue.length} dish(es) beside the ${ss.eraBasin ? 'washbasin' : 'sink'}.`;
    writeState(game, { ...cur, sinkState: { ...ss, step: 'water-soap' }, roleplayCaption: notice });
    return { ok: true, done: false, notice };
  }
  if (action === 'water-soap') {
    const hasBurnt = queue.some((d) => d.grime === 'burnt' && !d.soaked);
    const notice = ss.eraBasin ? 'Poured warm water from the bucket with lye soap.' : 'Filled the sink with warm soapy suds.';
    writeState(game, {
      ...cur,
      sinkState: { ...ss, waterFilled: true, soapAdded: true, step: hasBurnt ? 'soak' : queue.length > 0 ? 'scrub' : 'done' },
      roleplayCaption: notice,
    });
    return { ok: true, done: false, notice };
  }
  if (action === 'soak') {
    const soakedQueue = queue.map((d) => (d.grime === 'burnt' ? { ...d, soaked: true } : d));
    game.emit('world.kitchen.dishware', { placeId: loc, state: { ...dw, dirtyQueue: soakedQueue } });
    const notice = 'Soaked burnt cookware in hot suds — grime loosened!';
    writeState(game, { ...cur, sinkState: { ...ss, step: 'scrub' }, roleplayCaption: notice });
    return { ok: true, done: false, notice };
  }
  if (action === 'scrub') {
    const active = queue[0];
    if (!active) {
      const nextStep: DishwashStepId = dw.dryingPlates > 0 ? 'dry' : 'done';
      writeState(game, { ...cur, sinkState: { ...ss, step: nextStep }, roleplayCaption: 'All dishes scrubbed!' });
      return { ok: true, done: nextStep === 'done', notice: 'All dishes scrubbed!' };
    }
    if (active.grime === 'burnt' && !active.soaked) {
      active.soaked = true;
      game.emit('world.kitchen.dishware', { placeId: loc, state: { ...dw, dirtyQueue: queue } });
      const notice = `Softened burnt grime on ${active.label} — scrub once more!`;
      writeState(game, { ...cur, sinkState: { ...ss, step: 'scrub' }, roleplayCaption: notice });
      return { ok: true, done: false, notice };
    }
    active.scrubbed = true;
    game.emit('world.kitchen.dishware', { placeId: loc, state: { ...dw, dirtyQueue: queue } });
    const notice = `Scrubbed ${active.label} clean — ready to rinse!`;
    writeState(game, { ...cur, sinkState: { ...ss, step: 'rinse' }, roleplayCaption: notice });
    return { ok: true, done: false, notice };
  }
  // action === 'rinse'
  if (queue.length === 0) {
    return { ok: true, done: dw.dryingPlates === 0, notice: 'Nothing left to rinse.' };
  }
  const finished = queue.shift()!;
  const newDirty = Math.max(0, queue.length);
  const newDrying = dw.dryingPlates + 1;
  const spotless = newDirty === 0;
  const nextDw: KitchenDishwareState = {
    ...dw,
    dirtyPlates: newDirty,
    dirtyQueue: queue,
    dryingPlates: newDrying,
    dryingReadyAt: game.world.time + 15,
    ...(spotless ? { sparklingUntil: game.world.time + 180 } : {}),
  };
  game.emit('world.kitchen.dishware', { placeId: loc, state: nextDw });
  game.emit('kitchen.dishes', { place: loc, set: newDirty });
  if (spotless) {
    if (game.hasCondition(actorId, 'cluttered-sink')) game.removeCondition(actorId, 'cluttered-sink');
    game.addStats(actorId, { 'need.hygiene': 3, 'need.fun': 4 });
  }
  const nextDish = queue[0];
  const nextStep: DishwashStepId = spotless ? 'dry' : nextDish?.grime === 'burnt' && !nextDish.soaked ? 'soak' : 'scrub';
  const notice = spotless
    ? `Rinsed ${finished.label} onto drying rack — ✨ Sparkling Kitchen (+10% cooking)!`
    : `Rinsed ${finished.label} onto drying rack (${newDirty} left).`;
  writeState(game, {
    ...cur,
    sinkState: { ...ss, washedCount: ss.washedCount + 1, step: nextStep },
    roleplayCaption: notice,
  });
  return { ok: true, done: false, notice };
}

export function takeCarriedPlateBite(
  game: Game,
  actorId: Id = game.player.id,
): { ok: boolean; done: boolean; sick: boolean; bitesLeft: number; notice: string } {
  const cp = carriedPlateOf(game.world, actorId);
  if (!cp) return { ok: false, done: true, sick: false, bitesLeft: 0, notice: 'Not carrying a plate.' };
  const meal = cp.meal;
  const bitesNow = Math.max(1, meal.bitesLeft);
  const foodSlice = round1(meal.foodGain / 3);
  const funSlice = round1(meal.funGain / 3);
  const energySlice = round1(meal.energyGain / 3);
  game.addStats(actorId, {
    'need.food': foodSlice,
    'need.fun': funSlice,
    ...(energySlice !== 0 ? { 'need.energy': energySlice } : {}),
  });
  const sick = applyRawIllnessCheck(game, actorId, meal);
  const bitesLeft = bitesNow - 1;
  const illnessTriggered = meal.illnessTriggered || sick;
  if (bitesLeft <= 0) {
    const servingsLeft = Math.max(0, meal.servingsLeft - 1);
    if (servingsLeft <= 0) {
      game.emit('world.kitchen.carried.clear', { actorId });
      recordFinishedDirtyPlate(game, cp.originPlaceId);
      return {
        ok: true,
        done: true,
        sick,
        bitesLeft: 0,
        notice: sick ? `Finished ${meal.title}, but it upset your stomach!` : `Finished ${meal.title} — dish added to sink.`,
      };
    }
    game.emit('world.kitchen.carried.set', {
      state: { ...cp, meal: { ...meal, bitesLeft: 3, servingsLeft, ...(illnessTriggered ? { illnessTriggered: true } : {}) } },
    });
    return { ok: true, done: false, sick, bitesLeft: 3, notice: `Finished a serving! ${servingsLeft} serving(s) left.` };
  }
  game.emit('world.kitchen.carried.set', {
    state: { ...cp, meal: { ...meal, bitesLeft, ...(illnessTriggered ? { illnessTriggered: true } : {}) } },
  });
  return {
    ok: true,
    done: false,
    sick,
    bitesLeft,
    notice: sick ? `Undercooked ${meal.title} upset your stomach! (${bitesLeft} left)` : `Took a bite of ${meal.title} (${bitesLeft} left).`,
  };
}

export function setDownCarriedPlate(game: Game, actorId: Id = game.player.id, surfaceLabel = 'Table'): CarriedPlateState | null {
  const cp = carriedPlateOf(game.world, actorId);
  if (!cp) return null;
  const next: CarriedPlateState = cp.setDownAt
    ? { actorId: cp.actorId, originPlaceId: cp.originPlaceId, meal: cp.meal, ...(cp.ateFromPan ? { ateFromPan: true } : {}) }
    : { ...cp, setDownAt: { placeId: game.world.characters[actorId]?.location ?? cp.originPlaceId, surfaceLabel } };
  game.emit('world.kitchen.carried.set', { state: next });
  return next;
}

export function finishCarriedPlate(game: Game, actorId: Id = game.player.id): { ok: boolean; sick: boolean; notice: string } {
  const cp = carriedPlateOf(game.world, actorId);
  if (!cp) return { ok: false, sick: false, notice: 'Not carrying a plate.' };
  const meal = cp.meal;
  const frac = Math.max(1, meal.bitesLeft) / 3;
  game.addStats(actorId, {
    'need.food': round1(meal.foodGain * frac),
    'need.fun': round1(meal.funGain * frac),
    ...(meal.energyGain !== 0 ? { 'need.energy': round1(meal.energyGain * frac) } : {}),
  });
  const sick = applyRawIllnessCheck(game, actorId, meal);
  game.emit('world.kitchen.carried.clear', { actorId });
  recordFinishedDirtyPlate(game, cp.originPlaceId);
  return {
    ok: true,
    sick,
    notice: sick ? `Finished ${meal.title}, but it upset your stomach!` : `Enjoyed ${meal.title} — dirty dish ready for the sink.`,
  };
}

export function registerKitchenLive(api: ModApi): void {
  api.item({
    id: 'folding-step-stool',
    label: 'Folding Step-Stool',
    price: 22,
    tags: ['furniture', 'kitchen', 'tool', 'step-stool', 'shop:general'],
    description: 'A sturdy folding wooden step-stool that lifts shorter cooks comfortably to standard counter and upper-shelf height.',
  });
  api.event<{ unit: FoodStorageUnit }>({
    id: 'world.kitchen.storage.register',
    reduce(world, d) {
      const next = { ...storageRegistryOf(world), [d.unit.id]: { ...d.unit } };
      world.flags[FOOD_STORAGE_FLAG] = next as unknown as Json;
    },
  });
  api.event<{ key: string; slot: ActiveKitchenCookSlot }>({
    id: 'world.kitchen.slot.set',
    reduce(world, d) {
      const next = {
        ...cookSlotsMapOf(world),
        [d.key]: { ...d.slot, pickedItems: [...d.slot.pickedItems], seasoningIds: [...d.slot.seasoningIds] },
      };
      world.flags[KITCHEN_COOK_SLOTS_FLAG] = next as unknown as Json;
    },
  });
  api.event<{ key: string }>({
    id: 'world.kitchen.slot.clear',
    reduce(world, d) {
      const prev = cookSlotsMapOf(world);
      if (!(d.key in prev)) return;
      const next = { ...prev };
      delete next[d.key];
      if (Object.keys(next).length === 0) delete world.flags[KITCHEN_COOK_SLOTS_FLAG];
      else world.flags[KITCHEN_COOK_SLOTS_FLAG] = next as unknown as Json;
    },
  });
  api.event<{ placeId: Id; state: KitchenDishwareState }>({
    id: 'world.kitchen.dishware',
    reduce(world, d) {
      const next = {
        ...dishwareMapOf(world),
        [d.placeId]: {
          ...d.state,
          ...(d.state.dirtyQueue ? { dirtyQueue: d.state.dirtyQueue.map((item) => ({ ...item })) } : {}),
        },
      };
      world.flags[KITCHEN_DISHWARE_FLAG] = next as unknown as Json;
    },
  });
  api.event<{ state: CarriedPlateState }>({
    id: 'world.kitchen.carried.set',
    reduce(world, d) {
      const next = {
        ...carriedPlatesMapOf(world),
        [d.state.actorId]: {
          ...d.state,
          meal: { ...d.state.meal, ...(d.state.meal.sharedWith ? { sharedWith: [...d.state.meal.sharedWith] } : {}) },
          ...(d.state.setDownAt ? { setDownAt: { ...d.state.setDownAt } } : {}),
        },
      };
      world.flags[CARRIED_PLATES_FLAG] = next as unknown as Json;
    },
  });
  api.event<{ actorId: Id }>({
    id: 'world.kitchen.carried.clear',
    reduce(world, d) {
      const prev = carriedPlatesMapOf(world);
      if (!(d.actorId in prev)) return;
      const next = { ...prev };
      delete next[d.actorId];
      if (Object.keys(next).length === 0) delete world.flags[CARRIED_PLATES_FLAG];
      else world.flags[CARRIED_PLATES_FLAG] = next as unknown as Json;
    },
  });
  api.event<{ actorId: Id; style: CookingStyle }>({
    id: 'world.kitchen.style',
    noise: true,
    reduce(world, d) {
      const prev = kitchenMapOf(world)[d.actorId];
      if (!prev) return;
      world.flags[KITCHEN_LIVE_FLAG] = {
        ...kitchenMapOf(world),
        [d.actorId]: { ...prev, cookingStyle: d.style, styleOverridden: true },
      } as unknown as Json;
    },
  });
  api.event<{
    actorId: Id;
    style: CookingStyle;
    pickedItems: Id[];
    steps: GatherTripStep[];
    skipGather: boolean;
    prepMethod?: PrepMethod;
    cookMethod: CookMethod;
  }>({
    id: 'world.kitchen.gather',
    noise: true,
    reduce(world, d) {
      const prev = kitchenMapOf(world)[d.actorId];
      if (!prev) return;
      const isSloppy = d.style === 'sloppy';
      const next: KitchenLiveState = {
        ...prev,
        cookingStyle: d.style,
        pickedItems: [...d.pickedItems],
        cookMethod: d.cookMethod,
        ...(d.prepMethod ? { prepMethod: d.prepMethod, gatherTargetPrepMethod: d.prepMethod } : {}),
        gatherTargetCookMethod: d.cookMethod,
        gatherSteps: d.steps.map((s) => ({ ...s, itemIds: [...s.itemIds] })),
        gatherIndex: 0,
        stage: isSloppy || d.skipGather || d.steps.length === 0 ? prev.stage : 'gather',
        ...(isSloppy
          ? {
              counterMessLevel: 1,
              extraDirtyDishes: 1,
              roleplayCaption: 'Jumped straight to the pan — winging it!',
              midCookDash: { active: false, itemLabel: '', fromStorage: 'fridge', caption: '', dashesDone: 0 },
            }
          : d.steps.length > 0 && !d.skipGather
            ? { roleplayCaption: `Gathering from ${d.steps[0]!.label}…` }
            : {}),
      };
      world.flags[KITCHEN_LIVE_FLAG] = { ...kitchenMapOf(world), [d.actorId]: next } as unknown as Json;
    },
  });
  api.event<{ actorId: Id; skipAll: boolean }>({
    id: 'world.kitchen.gather.step',
    noise: true,
    reduce(world, d) {
      const prev = kitchenMapOf(world)[d.actorId];
      if (!prev || prev.stage !== 'gather') return;
      const steps = (prev.gatherSteps ?? []).map((s) => ({ ...s, itemIds: [...s.itemIds] }));
      const idx = prev.gatherIndex ?? 0;
      if (d.skipAll) {
        for (const s of steps) s.done = true;
      } else if (steps[idx]) {
        steps[idx]!.done = true;
      }
      const nextIdx = d.skipAll ? steps.length : idx + 1;
      const caption = nextIdx < steps.length ? `Gathering from ${steps[nextIdx]!.label}…` : 'All gathered — heading to counter!';
      world.flags[KITCHEN_LIVE_FLAG] = {
        ...kitchenMapOf(world),
        [d.actorId]: { ...prev, gatherSteps: steps, gatherIndex: nextIdx, roleplayCaption: caption },
      } as unknown as Json;
    },
  });
  api.event<{ actorId: Id }>({
    id: 'world.kitchen.dash.resolve',
    noise: true,
    reduce(world, d) {
      const prev = kitchenMapOf(world)[d.actorId];
      if (!prev?.midCookDash) return;
      world.flags[KITCHEN_LIVE_FLAG] = {
        ...kitchenMapOf(world),
        [d.actorId]: {
          ...prev,
          midCookDash: {
            ...prev.midCookDash,
            active: false,
            dashesDone: prev.midCookDash.dashesDone + 1,
          },
          roleplayCaption: 'Back at the burner!',
        },
      } as unknown as Json;
    },
  });
  api.event<{ actorId: Id }>({
    id: 'world.kitchen.fridge.close',
    noise: true,
    reduce(world, d) {
      const prev = kitchenMapOf(world)[d.actorId];
      if (!prev) return;
      world.flags[KITCHEN_LIVE_FLAG] = {
        ...kitchenMapOf(world),
        [d.actorId]: { ...prev, fridgeLeftAjar: false, roleplayCaption: 'Closed the fridge door.' },
      } as unknown as Json;
    },
  });
  api.event<{ actorId: Id }>({
    id: 'world.kitchen.carry.table',
    noise: true,
    reduce(world, d) {
      const carriedPrev = carriedPlatesMapOf(world);
      const cp = carriedPrev[d.actorId];
      if (!cp) return;
      const nextCarried = { ...carriedPrev };
      delete nextCarried[d.actorId];
      if (Object.keys(nextCarried).length === 0) delete world.flags[CARRIED_PLATES_FLAG];
      else world.flags[CARRIED_PLATES_FLAG] = nextCarried as unknown as Json;
      const loc = world.characters[d.actorId]?.location ?? cp.originPlaceId;
      const restored: KitchenLiveState = {
        actorId: d.actorId,
        placeId: loc,
        stage: 'eat',
        pickedItems: [],
        portions: cp.meal.portions,
        heatPct: 0,
        donenessPct: 100,
        chopsDone: 0,
        seasoningIds: [],
        qualityScore: cp.meal.score,
        platedMeal: {
          ...cp.meal,
          bitesLeft: Math.max(1, cp.meal.bitesLeft || 3),
          ...(cp.meal.sharedWith ? { sharedWith: [...cp.meal.sharedWith] } : {}),
        },
        startedAt: world.time,
      };
      world.flags[KITCHEN_LIVE_FLAG] = { ...kitchenMapOf(world), [d.actorId]: restored } as unknown as Json;
    },
  });
  api.event<{ state: KitchenLiveState }>({
    id: 'world.kitchen.state',
    reduce(world, d) {
      const next = {
        ...kitchenMapOf(world),
        [d.state.actorId]: {
          ...d.state,
          pickedItems: [...d.state.pickedItems],
          seasoningIds: [...d.state.seasoningIds],
          ...(d.state.gatherSteps ? { gatherSteps: d.state.gatherSteps.map((s) => ({ ...s, itemIds: [...s.itemIds] })) } : {}),
          ...(d.state.midCookDash ? { midCookDash: { ...d.state.midCookDash } } : {}),
          ...(d.state.sinkState ? { sinkState: { ...d.state.sinkState } } : {}),
          ...(d.state.platedMeal
            ? {
                platedMeal: {
                  ...d.state.platedMeal,
                  ...(d.state.platedMeal.sharedWith ? { sharedWith: [...d.state.platedMeal.sharedWith] } : {}),
                },
              }
            : {}),
        },
      };
      world.flags[KITCHEN_LIVE_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ actorId: Id }>({
    id: 'world.kitchen.clear',
    reduce(world, d) {
      const prev = kitchenMapOf(world);
      if (!(d.actorId in prev)) return;
      const next = { ...prev };
      delete next[d.actorId];
      if (Object.keys(next).length === 0) delete world.flags[KITCHEN_LIVE_FLAG];
      else world.flags[KITCHEN_LIVE_FLAG] = next as unknown as Json;
    },
  });
}
