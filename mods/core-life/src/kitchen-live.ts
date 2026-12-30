// Hero live Kitchen & Food loop engine (`kitchen-live`).
// Drives openable Fridge/Larder shelves -> guided or improvised Prep -> Live Stove/Hearth
// -> Plate -> Eat -> Live Sink across 2D Side, 2.5D, and 3D with era-adapted labels and NPC parity.
// Setting-free, zero cross-mod imports, sparse/pruned flags, and zero `game.rng` mutation.

import type { Game, Id, ItemDef, Json, ModApi, RecipeDef, World } from '@lifesim/engine';
import { containerContents, homeContainerId, syncEncumbrance } from './carry';
import { buildSingleItemRecipe, executeCookRecipe, isReadyToEatItem, matchRecipeForIngredients, qualityTierOf, recipesOf } from './cooking';
import { freshnessOf } from './food-health';
import { diceFor } from './lines';
import { cancelLiveInteraction, startLiveInteraction } from './live-interactions';
import { economyRealismOf } from './processes';
import { resolveWorldProfile } from './world-profile';

export const KITCHEN_LIVE_FLAG = 'kitchenLive';

export type KitchenStage = 'fridge' | 'prep' | 'stove' | 'plate' | 'sink';

export interface KitchenEraLabels {
  coldStorage: string;
  prep: string;
  stove: string;
  sink: string;
  plate: string;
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
  score: number;
  tierLabel: string;
}

export interface KitchenLiveState {
  actorId: Id;
  placeId: Id;
  stage: KitchenStage;
  pickedItems: Id[];
  recipeId?: Id;
  recipeTitle?: string;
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
    };
  }
  if (era === 'industrial' || kit === 'steampunk' || kit === 'industrial') {
    return {
      coldStorage: 'Icebox & Pantry',
      prep: 'Butcher Block',
      stove: 'Cast-Iron Range',
      sink: 'Scullery Sink',
      plate: 'Ceramic Plate',
    };
  }
  if (era === 'scifi' || kit === 'station' || kit === 'sci-fi') {
    return {
      coldStorage: 'Cold-Locker & Ration Bay',
      prep: 'Prep Counter',
      stove: 'Induction Cooktop',
      sink: 'Hydro-Sink',
      plate: 'Thermal Tray',
    };
  }
  return {
    coldStorage: 'Fridge & Pantry',
    prep: 'Cutting Board',
    stove: 'Stove & Skillet',
    sink: 'Kitchen Sink',
    plate: 'Dinner Plate',
  };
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

/** Move picked items from fridge/larder onto the prep counter / cutting board. */
export function startKitchenPrep(game: Game, actorId: Id = game.player.id): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) return null;
  const labels = kitchenEraLabelsOf(game.world);
  const next: KitchenLiveState = { ...cur, stage: 'prep' };
  writeState(game, next);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-prep',
      stationId: `${cur.placeId}:prep`,
      label: labels.prep,
      placeId: cur.placeId,
      focusCamera: true,
    });
  }
  return next;
}

/** Perform an interactive prep step (`chop` or `season`). */
export function stepKitchenPrep(game: Game, actorId: Id, action: 'chop' | 'season', seasoningId?: Id): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) return null;
  let chopsDone = cur.chopsDone;
  const seasoningIds = [...cur.seasoningIds];
  let qualityScore = cur.qualityScore;
  if (action === 'chop') {
    chopsDone += 1;
    qualityScore = Math.min(100, qualityScore + 6);
  } else if (action === 'season' && seasoningId && !seasoningIds.includes(seasoningId)) {
    seasoningIds.push(seasoningId);
    qualityScore = Math.min(100, qualityScore + 5);
  }
  const next: KitchenLiveState = { ...cur, chopsDone, seasoningIds, qualityScore };
  writeState(game, next);
  return next;
}

/** Transition onto the live Stove/Hearth with active heat & doneness bars. */
export function startKitchenStove(game: Game, actorId: Id = game.player.id): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId) ?? openFridgeLive(game, actorId);
  const labels = kitchenEraLabelsOf(game.world);
  const next: KitchenLiveState = {
    ...cur,
    stage: 'stove',
    heatPct: Math.max(55, cur.heatPct),
    donenessPct: Math.max(10, cur.donenessPct),
  };
  writeState(game, next);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'kitchen-stove',
      stationId: `${cur.placeId}:stove`,
      label: labels.stove,
      placeId: cur.placeId,
      focusCamera: true,
    });
  }
  return next;
}

/** Perform a live stove/hearth step (`heat` / `stir` / `flip`) respecting `Cozy` / `Living` realism. */
export function stepKitchenStove(game: Game, actorId: Id, action: 'heat' | 'stir' | 'flip'): KitchenLiveState | null {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) return null;
  const cozy = economyRealismOf(game) === 'cozy';
  let heatPct = cur.heatPct;
  let donenessPct = cur.donenessPct;
  let qualityScore = cur.qualityScore;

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

  const next: KitchenLiveState = { ...cur, heatPct, donenessPct, qualityScore };
  writeState(game, next);
  return next;
}

/** Plate the cooked meal, consume real ingredients, award cooking XP, and dirty a dish for live washing. */
export function plateKitchenMeal(game: Game, actorId: Id = game.player.id): { ok: boolean; summary?: PlatedMealSummary; notice: string } {
  const cur = kitchenLiveOf(game.world, actorId);
  if (!cur) return { ok: false, notice: 'No active cooking session.' };

  const shelfIds = fridgeShelvesOf(game, actorId).map((s) => s.itemId);
  const effectiveIds = cur.pickedItems.length > 0 ? cur.pickedItems : shelfIds.slice(0, 1);
  const recipe =
    (cur.recipeId ? recipesOf(game).find((r) => r.id === cur.recipeId) : undefined) ?? buildImprovisedRecipe(game, effectiveIds, cur.seasoningIds);

  if (!recipe) {
    return { ok: false, notice: 'Grab at least one ingredient before plating.' };
  }

  const score = Math.max(10, Math.min(100, Math.round(cur.qualityScore)));
  const outcome = executeCookRecipe(game, actorId, recipe, score, 'freestyle', { skipAdvance: true });
  let summary: PlatedMealSummary;

  if (outcome.ok) {
    summary = { title: recipe.label, foodGain: outcome.foodGain, score: outcome.score, tierLabel: outcome.tierLabel };
  } else {
    // Graceful Day-1 fallback when using starter generic `groceries` (or non-stovetop pack item).
    const actor = game.world.characters[actorId];
    if (actor && (actor.inventory.groceries ?? 0) > 0) {
      game.give(actorId, 'groceries', -1);
    } else if (actor && effectiveIds[0] && (actor.inventory[effectiveIds[0]] ?? 0) > 0) {
      game.give(actorId, effectiveIds[0], -1);
    }
    const { label: tierLabel, mult } = qualityTierOf(score);
    const foodGain = Math.round(42 * mult);
    game.addStats(actorId, { 'need.food': foodGain, 'need.fun': 8, 'skill.cooking': 2.5 });
    game.emit('kitchen.dishes', { place: cur.placeId, delta: 1 });
    syncEncumbrance(game, actorId);
    summary = { title: recipe.label, foodGain, score, tierLabel };
  }

  const next: KitchenLiveState = { ...cur, stage: 'plate', platedMeal: summary };
  writeState(game, next);
  return { ok: true, summary, notice: `Plated ${summary.title} (${summary.tierLabel}, +${summary.foodGain} food).` };
}

/** Finish eating the plated meal, grant comfort bonus, and prune active kitchen flags cleanly. */
export function eatPlatedMeal(game: Game, actorId: Id = game.player.id): { ok: boolean; notice: string } {
  const cur = kitchenLiveOf(game.world, actorId);
  const meal = cur?.platedMeal;
  if (meal && meal.score >= 70) {
    game.addStats(actorId, { 'need.fun': 4 });
  }
  clearState(game, actorId);
  cancelLiveInteraction(game, actorId);
  return { ok: true, notice: meal ? `Enjoyed ${meal.title}!` : 'Finished meal.' };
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
  eatPlatedMeal(game, npcId);
  return null;
}

export function registerKitchenLive(api: ModApi): void {
  api.event<{ state: KitchenLiveState }>({
    id: 'world.kitchen.state',
    reduce(world, d) {
      const next = {
        ...kitchenMapOf(world),
        [d.state.actorId]: {
          ...d.state,
          pickedItems: [...d.state.pickedItems],
          seasoningIds: [...d.state.seasoningIds],
          ...(d.state.platedMeal ? { platedMeal: { ...d.state.platedMeal } } : {}),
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
