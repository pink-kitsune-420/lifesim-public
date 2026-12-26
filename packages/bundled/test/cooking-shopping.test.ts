import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  CLUTTERED_SINK_AT,
  DEFAULT_MODS,
  MAX_SINK_DISHES,
  SUPERMARKET_INGREDIENTS,
  addRecipeMissingToGroceryList,
  allWebsitesOf,
  brainstormFridgeIdeas,
  buildFreestyleRecipe,
  buildSingleItemRecipe,
  checkRecipe,
  checkoutShoppingCart,
  containerItemCount,
  dirtyDishesAt,
  eatKitchenItem,
  executeCookRecipe,
  groceryListOf,
  homeContainerId,
  isReadyToEatItem,
  isRecipeKnown,
  knownRecipeIds,
  mealtimeOf,
  missingForRecipe,
  ownedAppliances,
  packToMod,
  planSmartAutoCook,
  recipesOf,
  reheatLeftover,
  resolveAutoCookScore,
  shoppingPresetsForPlace,
  storeCatalogForPlace,
  studyRecipe,
  suggestCartForGoal,
  unpackGroceriesBag,
  washKitchenDishes,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 51) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Avery', pronouns: 'they', age: 25 } });

describe('Modular Cooking, Dishwashing, Specific Groceries & Smart Shopping', () => {
  it('ships 32 supermarket ingredients, 20 recipes, presets, AI/offline cart assistant, and multi-item checkout', async () => {
    const g = start(101);
    expect(SUPERMARKET_INGREDIENTS.length).toBeGreaterThanOrEqual(32);
    expect(recipesOf(g).length).toBeGreaterThanOrEqual(20);

    // Visit Corner Market during open hours
    g.emit('time.advance', { to: 10 * 60 });
    const market = Object.values(g.world.places).find((p) => p.tags.includes('shop:groceries'))!;
    g.emit('move', { who: 'player', to: market.id });

    const catalog = storeCatalogForPlace(g, market.id);
    expect(catalog.length).toBeGreaterThanOrEqual(32);
    expect(new Set(catalog.map((c) => c.aisle)).size).toBeGreaterThanOrEqual(6);

    const presets = shoppingPresetsForPlace(g, market.id);
    expect(presets.some((p) => p.id === 'preset.italian-pasta')).toBe(true);

    // Offline shopping assistant respects budget & real store stock
    const suggestion = await suggestCartForGoal(g, market.id, 'Italian pasta night under €20');
    expect(suggestion.source).toBe('offline');
    expect(suggestion.items.length).toBeGreaterThan(0);
    expect(suggestion.total).toBeLessThanOrEqual(20);

    // Missing ingredients helper for Mushroom Garlic Pasta -> checkout cart cleanly
    const pastaRecipe = recipesOf(g).find((r) => r.id === 'recipe.mushroom-garlic-pasta')!;
    const missing = missingForRecipe(g, 'player', pastaRecipe);
    expect(Object.keys(missing).length).toBe(4);
    const beforeMoney = g.stat('player', 'money');
    const res = checkoutShoppingCart(g, 'player', market.id, missing);
    expect(res.ok).toBe(true);
    expect(res.boughtCount).toBe(4);
    expect(g.stat('player', 'money')).toBeLessThan(beforeMoney);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('cooks recipes with minigame/auto-cook, stores batch leftovers, tracks dirty dishes & dishwasher, and supports freestyle cooking', () => {
    const g = start(102);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });
    g.setStats('player', { 'need.food': 30, 'need.energy': 80 });

    // Stock ingredients directly in Home Pantry for Mushroom Garlic Pasta (yields 2 portions, 2 dishes)
    const pantry = homeContainerId(homeId, 'pantry');
    for (const id of ['ing.pasta', 'ing.mushrooms', 'ing.garlic', 'ing.parmesan']) {
      g.emit('storage.adjust', { container: pantry, item: id, delta: 2 });
    }
    const pasta = recipesOf(g).find((r) => r.id === 'recipe.mushroom-garlic-pasta')!;
    expect(checkRecipe(g, 'player', pasta).ok).toBe(true);

    // Auto-cook score is deterministic & bounded
    const autoScore = resolveAutoCookScore(g, 'player', pasta);
    expect(autoScore).toBeGreaterThanOrEqual(15);
    expect(autoScore).toBeLessThanOrEqual(99);

    // Execute minigame Chef-Grade cook (94/100) -> restores food, grants Home-Cooked Glow + Chef's Pride, stores 1 batch + 1 bonus craft leftover, adds 2 dirty dishes
    const cooked = executeCookRecipe(g, 'player', pasta, 94, 'minigame');
    expect(cooked.ok).toBe(true);
    expect(cooked.tier).toBe('chef');
    expect(cooked.leftoversStored).toBe(2);
    expect(containerItemCount(g, homeContainerId(homeId, 'fridge'), 'leftover-meal')).toBe(2);
    expect(g.hasCondition('player', 'home-cooked')).toBe(true);
    expect(dirtyDishesAt(g, homeId)).toBe(2);

    // Freestyle cooking with 2 pantry ingredients + stovetop works cleanly
    const freestyle = buildFreestyleRecipe(g, ['ing.pasta', 'ing.mushrooms', 'ing.garlic'], 'appliance:stovetop');
    const freeRes = executeCookRecipe(g, 'player', freestyle, 78, 'freestyle');
    expect(freeRes.ok).toBe(true);
    expect(dirtyDishesAt(g, homeId)).toBe(3);

    // Reheat leftover -> restores food & hits Cluttered Sink at 4 dirty dishes!
    const reheat = reheatLeftover(g, 'player');
    expect(reheat.ok).toBe(true);
    expect(dirtyDishesAt(g, homeId)).toBe(CLUTTERED_SINK_AT);
    expect(g.hasCondition('player', 'cluttered-sink')).toBe(true);

    // Full sink (6 dishes) blocks further cooking until washed
    g.emit('kitchen.dishes', { place: homeId, set: MAX_SINK_DISHES });
    expect(checkRecipe(g, 'player', pasta).sinkFull).toBe(true);

    // Hand washing clears sink in 10 min; Countertop Dishwasher clears sink in 2 min!
    const handWash = washKitchenDishes(g, 'player', homeId);
    expect(handWash.ok).toBe(true);
    expect(handWash.minutes).toBe(10);
    expect(dirtyDishesAt(g, homeId)).toBe(0);
    expect(g.hasCondition('player', 'cluttered-sink')).toBe(false);

    g.emit('home.furnish', { place: homeId, item: 'dishwasher' });
    expect(ownedAppliances(g, 'player', homeId).has('appliance:dishwasher')).toBe(true);
    g.emit('kitchen.dishes', { place: homeId, delta: 3 });
    const machineWash = washKitchenDishes(g, 'player', homeId);
    expect(machineWash.usedDishwasher).toBe(true);
    expect(machineWash.minutes).toBe(2);
    expect(dirtyDishesAt(g, homeId)).toBe(0);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('parses and registers custom recipes and shoppingPresets via Pack v2 JSON', () => {
    const built = packToMod({
      format: 'lifesim-pack',
      id: 'bistro-pack',
      name: 'Bistro Pack',
      version: '0.1.0',
      recipes: [
        {
          id: 'bistro-pack.truffle-eggs',
          label: 'Truffle Butter Eggs',
          category: 'Breakfast',
          description: 'Silky eggs with butter and herbs.',
          ingredients: { 'ing.eggs': 1, 'ing.butter': 1 },
          minutes: 10,
          difficulty: 20,
          food: 50,
          dishes: 1,
        },
      ],
      shoppingPresets: [
        {
          id: 'bistro-pack.morning',
          label: 'Bistro Morning',
          shopTag: 'shop:groceries',
          category: 'Meal Plan',
          description: 'Eggs & butter.',
          items: { 'ing.eggs': 1, 'ing.butter': 1 },
        },
      ],
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const loaded = loadMods([...BUNDLED_MODS, built.mod], [...OFFLINE_MODS, built.mod.id]);
    const g = Game.create(loaded.content, 'city.new-in-town', { seed: 12, player: { name: 'Avery', pronouns: 'they', age: 25 } });
    expect(recipesOf(g).some((r) => r.id === 'bistro-pack.truffle-eggs')).toBe(true);
    expect(isRecipeKnown(g, 'player', 'bistro-pack.truffle-eggs')).toBe(true);
  });

  it('tracks known recipes, organic freestyle discovery, cookbook study, ready-to-eat items, single-item quick cook, and scrub bonus', () => {
    const g = start(108);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });
    g.setStats('player', { 'need.food': 25, 'need.hygiene': 70 });

    // 1. Starter recipes known; advanced recipes hidden until discovered/studied
    // and so are the plain dishes farming, fishing and foraging bring.
    const plain = [
      ...['garden-pottage', 'pumpkin-soup', 'peas-and-beans', 'fried-fish', 'fishermans-stew'],
      ...['nettle-soup', 'field-mushrooms', 'woodland-supper', 'wild-garlic-potatoes'],
    ].map((id) => `recipe.${id}`);
    expect([...knownRecipeIds(g, 'player')]).toEqual(expect.arrayContaining(plain));
    expect(knownRecipeIds(g, 'player').size).toBe(5 + plain.length);
    expect(isRecipeKnown(g, 'player', 'recipe.tomato-basil-pasta')).toBe(true);
    expect(isRecipeKnown(g, 'player', 'recipe.mushroom-garlic-pasta')).toBe(false);

    // 2. Freestyle combining ingredients matching an unknown recipe discovers it organically!
    const pantry = homeContainerId(homeId, 'pantry');
    for (const id of ['ing.pasta', 'ing.mushrooms', 'ing.garlic', 'ing.parmesan', 'ing.eggs', 'ing.berries']) {
      g.emit('storage.adjust', { container: pantry, item: id, delta: 2 });
    }
    const combo = buildFreestyleRecipe(g, ['ing.pasta', 'ing.mushrooms', 'ing.garlic', 'ing.parmesan']);
    const disc = executeCookRecipe(g, 'player', combo, 82, 'freestyle');
    expect(disc.ok).toBe(true);
    expect(disc.discoveredRecipe?.id).toBe('recipe.mushroom-garlic-pasta');
    expect(isRecipeKnown(g, 'player', 'recipe.mushroom-garlic-pasta')).toBe(true);

    // 3. Studying a recipe from Cookbook/Blog permanently teaches it
    expect(isRecipeKnown(g, 'player', 'recipe.berry-pancakes')).toBe(false);
    const studied = studyRecipe(g, 'player', 'recipe.berry-pancakes', { source: 'cookbook' });
    expect(studied.ok).toBe(true);
    expect(isRecipeKnown(g, 'player', 'recipe.berry-pancakes')).toBe(true);

    // 4. Smart ready-to-eat vs raw-only items + Single-Item Quick Cook
    expect(isReadyToEatItem(g.content.items.require('ing.berries'))).toBe(true);
    expect(isReadyToEatItem(g.content.items.require('ing.pasta'))).toBe(false);
    expect(eatKitchenItem(g, 'player', 'ing.pasta').ok).toBe(false);
    expect(eatKitchenItem(g, 'player', 'ing.berries').ok).toBe(true);

    const friedEggs = buildSingleItemRecipe(g, 'ing.eggs');
    expect(friedEggs?.label).toBe('Fried Eggs');
    const eggRes = executeCookRecipe(g, 'player', friedEggs!, 86, 'minigame');
    expect(eggRes.ok).toBe(true);

    // Instant noodles can be cooked solo (Hot Instant Noodles) or mixed with ingredients!
    const hotNoodles = buildSingleItemRecipe(g, 'instant-noodles');
    expect(hotNoodles?.label).toBe('Hot Instant Noodles');
    expect(isReadyToEatItem(g.content.items.require('instant-noodles'))).toBe(false);
    expect(executeCookRecipe(g, 'player', hotNoodles!, 75, 'auto').ok).toBe(true);

    // 5. Hand-scrubbing dishes via tactile Sponge Sink takes 5m and awards mindful hygiene/stress bonuses
    const beforeHygiene = g.stat('player', 'need.hygiene');
    const scrubbed = washKitchenDishes(g, 'player', homeId, { scrubbed: true });
    expect(scrubbed.ok).toBe(true);
    expect(scrubbed.minutes).toBe(5);
    expect(g.stat('player', 'need.hygiene')).toBeGreaterThan(beforeHygiene + 1);
    expect(dirtyDishesAt(g, homeId)).toBe(0);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('plans mealtime-aware skill-based auto-cooking directly inside core-life.cook without double-advancing time', () => {
    const g = start(112);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });
    const pantry = homeContainerId(homeId, 'pantry');

    // Stock both a Breakfast recipe (Herb Scrambled Eggs) and a Dinner recipe (Classic Pomodoro Spaghetti)
    for (const id of ['ing.eggs', 'ing.butter', 'ing.basil', 'ing.pasta', 'ing.tomatoes', 'ing.olive-oil']) {
      g.emit('storage.adjust', { container: pantry, item: id, delta: 1 });
    }

    // Morning (08:00) -> picks Breakfast recipe automatically!
    g.emit('time.advance', { to: 8 * 60 });
    expect(mealtimeOf(g.world.time)).toBe('Breakfast');
    const morningPlan = planSmartAutoCook(g, 'player');
    expect(morningPlan?.kind).toBe('recipe');
    expect(morningPlan?.recipe?.id).toBe('recipe.herb-eggs');

    // Evening (18:30) -> picks Dinner recipe automatically and exposes dynamic label/minutes on core-life.cook!
    g.emit('time.advance', { to: 18 * 60 + 30 });
    expect(mealtimeOf(g.world.time)).toBe('Dinner');
    const cookOpt = g.options().find((o) => o.actionId === 'core-life.cook');
    expect(cookOpt?.enabled).toBe(true);
    expect(cookOpt?.label).toBe('Cook Classic Pomodoro Spaghetti');
    expect(cookOpt?.minutes).toBe(22);

    const beforeTime = g.world.time;
    g.setStats('player', { 'need.food': 30 });
    g.perform(cookOpt!.key);
    // Crucial: time advances exactly once (22 min), never double-advanced!
    expect(g.world.time - beforeTime).toBe(22);
    expect(g.stat('player', 'need.food')).toBeGreaterThan(60);
    expect(dirtyDishesAt(g, homeId)).toBeGreaterThan(0);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('supports persistent Grocery Lists across Kitchen and Market, auto-crosses off purchased items, hides legacy groceries in store, and unpacks starter bags', () => {
    const g = start(115);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });

    // Unpack starter generic groceries bag -> real ingredients in Home Pantry!
    const beforeBags = g.has('player', 'groceries');
    expect(beforeBags).toBeGreaterThan(0);
    const unpacked = unpackGroceriesBag(g, 'player');
    expect(unpacked.ok).toBe(true);
    expect(unpacked.items.length).toBeGreaterThanOrEqual(5);
    expect(g.has('player', 'groceries')).toBe(beforeBags - 1);

    // Add missing ingredients for Classic Pomodoro Spaghetti to Grocery List
    const pasta = recipesOf(g).find((r) => r.id === 'recipe.tomato-basil-pasta')!;
    const added = addRecipeMissingToGroceryList(g, 'player', pasta);
    expect(added.ok).toBe(true);
    expect(Object.keys(groceryListOf(g, 'player')).length).toBe(4);

    // Visit Corner Market -> legacy 'groceries' bag hidden from modern shelves, buying Grocery List crosses items off!
    g.emit('time.advance', { to: 10 * 60 });
    const market = Object.values(g.world.places).find((p) => p.tags.includes('shop:groceries'))!;
    g.emit('move', { who: 'player', to: market.id });
    const catalog = storeCatalogForPlace(g, market.id);
    expect(catalog.some((c) => c.item.id === 'groceries')).toBe(false);

    const list = groceryListOf(g, 'player');
    const bought = checkoutShoppingCart(g, 'player', market.id, list);
    expect(bought.ok).toBe(true);
    expect(Object.keys(groceryListOf(g, 'player')).length).toBe(0);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('brainstorms skill-adapted fridge ideas (beginner -> smart upgrades -> chef discoveries) and ships recipes.local', () => {
    const g = start(122);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });
    const pantry = homeContainerId(homeId, 'pantry');

    // Stock eggs, mushrooms, pasta, garlic, parmesan (which secretly forms Creamy Mushroom & Garlic Pasta!)
    for (const id of ['ing.eggs', 'ing.mushrooms', 'ing.pasta', 'ing.garlic', 'ing.parmesan']) {
      g.emit('storage.adjust', { container: pantry, item: id, delta: 1 });
    }

    // Beginner (Lv 5) -> simple quick ideas
    g.setStats('player', { 'skill.cooking': 5 });
    const begIdeas = brainstormFridgeIdeas(g, 'player', 3);
    expect(begIdeas.length).toBeGreaterThanOrEqual(2);
    expect(begIdeas.some((i) => i.tier === 'beginner')).toBe(true);

    // Intermediate (Lv 22) -> smart upgrades like Egg-Topped Loaded Instant Noodles!
    g.setStats('player', { 'skill.cooking': 22 });
    const midIdeas = brainstormFridgeIdeas(g, 'player', 3);
    expect(midIdeas.some((i) => i.badge === 'Smart upgrade' && /Instant Noodles/i.test(i.recipe.label))).toBe(true);

    // Skilled Chef (Lv 42) with Cast-Iron Skillet -> spots undiscovered Pan-Seared Garlic Butter Salmon hiding in the fridge!
    g.emit('home.furnish', { place: homeId, item: 'cookware-set' });
    for (const id of ['ing.salmon', 'ing.butter', 'ing.lemons']) {
      g.emit('storage.adjust', { container: pantry, item: id, delta: 1 });
    }
    g.setStats('player', { 'skill.cooking': 42 });
    const chefIdeas = brainstormFridgeIdeas(g, 'player', 3);
    expect(chefIdeas.some((i) => i.isDiscovery && i.recipe.id === 'recipe.garlic-butter-salmon')).toBe(true);

    // Built-in Hearth & Pan recipe website is indexed
    expect(allWebsitesOf(g).some((s) => s.domain === 'recipes.local' && s.builtin === 'recipes')).toBe(true);
  });
});
