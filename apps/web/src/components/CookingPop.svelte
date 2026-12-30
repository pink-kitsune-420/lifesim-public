<script lang="ts">
  import { money, type RecipeDef } from '@lifesim/engine';
  import {
    APPLIANCE_LABELS,
    CLUTTERED_SINK_AT,
    MAX_SINK_DISHES,
    SINGLE_ITEM_COOK_SPECS,
    addRecipeMissingToGroceryList,
    askChefFridgeIdeas,
    brainstormFridgeIdeas,
    buildActivityRoutineCutscene,
    buildFreestyleRecipe,
    buildSingleItemRecipe,
    checkRecipe,
    clearGroceryList,
    containerItemCount,
    dirtyDishesAt,
    drinkWater,
    eatKitchenItem,
    enterRoom,
    executeCookRecipe,
    expiringSoonItems,
    groceryListOf,
    homeContainerId,
    isInternetAvailable,
    isReadyToEatItem,
    itemGlycemicLoad,
    itemNutrients,
    kitchenStockOf,
    knownRecipeIds,
    matchRecipeForIngredients,
    ownedAppliances,
    ownedSeasoningsOf,
    planSmartAutoCook,
    providerFor,
    SIGNATURE_MASTERY_TARGET,
    recipeGlycemicLoad,
    recipeMasteryCount,
    recipeNutrients,
    recipesOf,
    reheatLeftover,
    removeFromGroceryList,
    resolveAutoCookScore,
    resolveItemAsset,
    resolveRecipeAsset,
    studyRecipe,
    topNutrientBadges,
    unpackGroceriesBag,
    vitalsOf,
    washKitchenDishes,
    type CookOutcome,
    type FridgeIdea,
  } from '@lifesim/bundled';
  import { cookingLevelInfo } from '../lib/cooking-level';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import DishwashSinkGame from './DishwashSinkGame.svelte';
  import KitchenCounterGame, { type CounterIngredient } from './KitchenCounterGame.svelte';
  import Pop from './Pop.svelte';
  import SkillTreeExplorer from './SkillTreeExplorer.svelte';

  let tab = $state<'now' | 'pantry' | 'cookbook'>('now');
  let showSinkGame = $state(false);
  let showCookbook = $state(false);
  let showCulinaryTree = $state(false);
  let showMoreReady = $state(false);
  let notice = $state('');
  let lastOutcome = $state<CookOutcome | null>(null);
  let lastCookedRecipe = $state<RecipeDef | null>(null);
  let lastCookedMode = $state<'minigame' | 'auto' | 'freestyle'>('auto');
  let aiIdea = $state<FridgeIdea | null>(null);
  let aiBusy = $state(false);
  let autoUnpackedOnce = false;
  let shellEl = $state<HTMLDivElement | null>(null);

  // Per-item optional pantry seasonings (0-2 toggles) when cooking a single ingredient
  let seasonOpenFor = $state<string | null>(null);
  let seasonMap = $state<Record<string, string[]>>({});

  function scrollTopNotice() {
    queueMicrotask(() => {
      shellEl?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  }

  function toggleSeasoning(itemId: string, seasonId: string) {
    const cur = seasonMap[itemId] ?? [];
    if (cur.includes(seasonId)) {
      seasonMap = { ...seasonMap, [itemId]: cur.filter((x) => x !== seasonId) };
    } else if (cur.length < 2) {
      seasonMap = { ...seasonMap, [itemId]: [...cur, seasonId] };
    }
  }

  // Gently auto-unpack 1 starter groceries bag & step into the Kitchen room when opening Kitchen at home
  $effect(() => {
    const g = session.game;
    if (!g || autoUnpackedOnce) return;
    autoUnpackedOnce = true;
    const me = g.player;
    if (!me.homeId || me.location !== me.homeId) return;
    const stock = kitchenStockOf(g, me.id);
    const hasRealIng = Object.entries(stock).some(([id, q]) => q > 0 && (g.content.items.get(id)?.tags.includes('ingredient') ?? false));
    session.mutate((game) => {
      enterRoom(game, me.location, 'kitchen');
      if (!hasRealIng && (stock.groceries ?? 0) > 0) {
        const res = unpackGroceriesBag(game, game.player.id);
        if (res.ok) notice = `Stocked your fridge from your starter bag: ${res.items.join(', ')}.`;
      }
    });
  });

  // Mix ingredients state (only shown when player taps "+ Mix" on items in Your Food & Pantry)
  let mixIds = $state<string[]>([]);
  let mixDevice = $state('appliance:stovetop');

  // Active Hands-on 2D SVG Kitchen Counter session
  let activeRecipe = $state<RecipeDef | null>(null);
  let activeMode = $state<'minigame' | 'freestyle'>('minigame');

  interface PantryRow {
    id: string;
    label: string;
    qty: number;
    thumb: string;
    sources: string[];
    isLeftover: boolean;
    isGroceries: boolean;
    canEatNow: boolean;
    eatFood: number;
    singleRecipe?: RecipeDef;
    singleOk: boolean;
    singleReason?: string;
    canMix: boolean;
    availableSeasonings: { id: string; short: string; label: string; food: number; qty: number }[];
    pickedSeasonings: string[];
  }

  function colorForIngredient(id: string): { color: string; accent: string } {
    if (/tomato|beef|chili|spices|berries/.test(id)) return { color: '#dc5b4a', accent: '#fca5a5' };
    if (/spinach|basil/.test(id)) return { color: '#45a163', accent: '#86efac' };
    if (/salmon/.test(id)) return { color: '#f0825a', accent: '#fed7aa' };
    if (/egg|cheddar|butter|lemon|honey|corn|tortilla|noodle/.test(id)) return { color: '#eab308', accent: '#fef08a' };
    if (/mushroom|soy|coffee|chocolate/.test(id)) return { color: '#8c6244', accent: '#d6b497' };
    if (/chicken|tofu|milk|parmesan|garlic|rice|flour/.test(id)) return { color: '#e7e0d2', accent: '#cbd5e1' };
    return { color: '#d4a359', accent: '#fde68a' };
  }

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const placeId = me.location;
    const dishes = dirtyDishesAt(g, placeId);
    const appliances = ownedAppliances(g, me.id, placeId);
    const stock = kitchenStockOf(g, me.id);
    const rawSkill = g.stat(me.id, 'skill.cooking');
    const cookingLevel = cookingLevelInfo(g.content.stats.get('skill.cooking'), rawSkill);
    const skill = cookingLevel.points;
    const knownSet = knownRecipeIds(g, me.id);
    const smartPlan = planSmartAutoCook(g, me.id);
    const fridgeIdeas = brainstormFridgeIdeas(g, me.id, 3);
    const expiringSoon = expiringSoonItems(g, me.id);
    const bestDevice = appliances.has('appliance:skillet') ? 'appliance:skillet' : 'appliance:stovetop';
    const fridgeId = me.homeId && placeId === me.homeId ? homeContainerId(me.homeId, 'fridge') : undefined;
    const pantryId = me.homeId && placeId === me.homeId ? homeContainerId(me.homeId, 'pantry') : undefined;
    const freezerId = me.homeId && placeId === me.homeId ? homeContainerId(me.homeId, 'freezer') : undefined;
    const sourcesOf = (itemId: string): string[] => {
      const s: string[] = [];
      if (fridgeId && containerItemCount(g, fridgeId, itemId) > 0) s.push('Fridge');
      if (pantryId && containerItemCount(g, pantryId, itemId) > 0) s.push('Pantry');
      if (freezerId && containerItemCount(g, freezerId, itemId) > 0) s.push('Freezer');
      if (g.has(me.id, itemId) > 0) s.push('Bag');
      return s;
    };
    const leftovers =
      (fridgeId ? containerItemCount(g, fridgeId, 'leftover-meal') : 0) +
      (pantryId ? containerItemCount(g, pantryId, 'leftover-meal') : 0) +
      g.has(me.id, 'leftover-meal');

    // Unified "Your Food & Pantry" list: every edible or cookable item the player owns right now
    const pantryRows: PantryRow[] = [];
    if (leftovers > 0) {
      pantryRows.push({
        id: 'leftover-meal',
        label: 'Home-Cooked Leftovers',
        qty: leftovers,
        thumb: resolveItemAsset({ id: 'leftover-meal', label: 'Home-Cooked Leftovers' }).url,
        sources: sourcesOf('leftover-meal'),
        isLeftover: true,
        isGroceries: false,
        canEatNow: false,
        eatFood: 46,
        singleOk: false,
        canMix: false,
        availableSeasonings: [],
        pickedSeasonings: [],
      });
    }

    for (const [id, qty] of Object.entries(stock)) {
      if (qty <= 0 || id === 'leftover-meal') continue;
      const it = g.content.items.get(id);
      if (!it) continue;
      const isGroceries = id === 'groceries' || it.tags.includes('groceries');
      const isIngredient = it.tags.includes('ingredient');
      const isSingleCook = id in SINGLE_ITEM_COOK_SPECS;
      const canEatNow = isReadyToEatItem(it);
      if (!isGroceries && !isIngredient && !isSingleCook && !canEatNow) continue;

      const availableSeasonings = isSingleCook ? ownedSeasoningsOf(g, me.id, id) : [];
      const availIds = new Set(availableSeasonings.map((s) => s.id));
      const pickedSeasonings = (seasonMap[id] ?? []).filter((sid) => availIds.has(sid));
      const singleRecipe = isSingleCook ? buildSingleItemRecipe(g, id, bestDevice, pickedSeasonings) : undefined;
      const singleCheck = singleRecipe ? checkRecipe(g, me.id, singleRecipe) : undefined;
      pantryRows.push({
        id,
        label: it.label,
        qty,
        thumb: resolveItemAsset({ id, label: it.label }).url,
        sources: sourcesOf(id),
        isLeftover: false,
        isGroceries,
        canEatNow,
        eatFood: it.effects?.stats?.['need.food'] ?? 14,
        singleRecipe,
        singleOk: singleCheck?.ok ?? false,
        singleReason: singleCheck?.reason,
        canMix: isIngredient || isSingleCook,
        availableSeasonings,
        pickedSeasonings,
      });
    }

    pantryRows.sort((a, b) => {
      const rank = (r: PantryRow) => (r.isLeftover ? 0 : r.canEatNow ? 1 : r.singleRecipe ? 2 : r.canMix ? 3 : 4);
      return rank(a) - rank(b) || a.label.localeCompare(b.label);
    });
    const quickReadyRows = pantryRows.filter((r) => r.isLeftover || r.isGroceries || r.canEatNow || !!r.singleRecipe);

    const allRecipes = recipesOf(g).map((r) => ({
      recipe: r,
      known: knownSet.has(r.id),
      check: checkRecipe(g, me.id, r),
      autoEst: resolveAutoCookScore(g, me.id, r),
      ingredients: Object.entries(r.ingredients).map(([id, need]) => ({
        id,
        label: g.content.items.get(id)?.label ?? id,
        need,
        have: stock[id] ?? 0,
      })),
    }));

    const knownRecipes = allRecipes
      .filter((r) => r.known)
      .sort((a, b) => Number(b.check.ok) - Number(a.check.ok) || a.recipe.difficulty - b.recipe.difficulty);

    const otherReadyRecipes = knownRecipes.filter((r) => r.check.ok && r.recipe.id !== smartPlan?.recipe?.id);
    const unknownRecipes = allRecipes.filter((r) => !r.known).sort((a, b) => a.recipe.difficulty - b.recipe.difficulty);

    const validMix = mixIds.filter((id) => (stock[id] ?? 0) > 0);
    const matchedMixRecipe = validMix.length >= 2 ? matchRecipeForIngredients(g, validMix) : undefined;
    const matchedMixKnown = matchedMixRecipe ? knownSet.has(matchedMixRecipe.id) : false;

    const cookDevices = [...appliances].filter((a) => a !== 'appliance:sink' && a !== 'appliance:dishwasher' && a !== 'appliance:chef-knife');
    const allAppliances = Object.entries(APPLIANCE_LABELS).map(([tag, label]) => ({
      tag,
      label,
      owned: appliances.has(tag),
    }));

    const sweetHalf = Math.min(28, Math.round(13 + skill * 0.14 + (appliances.has('appliance:chef-knife') ? 5 : 0)));
    const rawList = groceryListOf(g, me.id);
    const groceryListEntries = Object.entries(rawList)
      .filter(([, q]) => q > 0)
      .map(([id, qty]) => {
        const it = g.content.items.get(id);
        return { id, label: it?.label ?? id, qty, price: it?.price ?? 0 };
      });
    const groceryListTotal = Math.round(groceryListEntries.reduce((s, e) => s + e.price * e.qty, 0) * 100) / 100;

    return {
      dishes,
      hasDishwasher: appliances.has('appliance:dishwasher'),
      skill,
      cookingLevel,
      foodNeed: Math.round(g.stat(me.id, 'need.food')),
      smartPlan,
      fridgeIdeas,
      expiringSoon,
      canBrowseWeb: isInternetAvailable(g),
      hasAI: !!providerFor(g.content),
      skillTierLabel: cookingLevel.tierLabel,
      pantryRows,
      quickReadyRows,
      knownRecipes,
      otherReadyRecipes,
      unknownRecipes,
      validMix,
      matchedMixRecipe,
      matchedMixKnown,
      cookDevices,
      allAppliances,
      sweetHalf,
      groceryListEntries,
      groceryListTotal,
      cookActionKey: g.options().find((o) => o.actionId === 'core-life.cook' && o.enabled)?.key,
    };
  });

  const activeCounterIngredients = $derived.by<CounterIngredient[]>(() => {
    if (!activeRecipe || !session.game) return [];
    return Object.keys(activeRecipe.ingredients).map((id) => {
      const col = colorForIngredient(id);
      return {
        id,
        label: session.game!.content.items.get(id)?.label ?? id,
        color: col.color,
        accent: col.accent,
      };
    });
  });

  function startHandsOn(recipe: RecipeDef, mode: 'minigame' | 'freestyle' = 'minigame') {
    showSinkGame = false;
    activeRecipe = recipe;
    activeMode = mode;
    notice = '';
    ui.openStage({
      kind: 'cooking',
      recipe,
      mode,
      sweetHalf: v.sweetHalf,
      onFinish: (score, garnishLabel) => finishHandsOn(score, garnishLabel),
      onSkipAuto: () => skipHandsOnToAuto(),
      returnToPop: 'kitchen',
    });
  }

  function startSinkStage() {
    const ov = session.minigameActivityOverrides['chores.dishwash'];
    const mode =
      ov?.mode === 'cutscene' || ov?.mode === 'interactive' || ov?.mode === 'auto' ? ov.mode : session.resolveCategoryActivityMode('chores');
    if (mode === 'auto') {
      doWashDishes(false);
      return;
    }
    if (mode === 'cutscene' && session.game) {
      doWashDishes(false);
      const plan = buildActivityRoutineCutscene(
        session.game,
        {
          id: 'chores.dishwash',
          category: 'chores',
          title: 'Wash Dishes',
          subtitle: 'Warm soapy water and clean plates stacked to dry.',
          sceneProp: 'sink',
          posePair: ['cook-prep', 'cook-sear'],
          outfitContext: 'chore',
        },
        { optionLabel: 'Wash dishes' },
      );
      ui.openStage({ kind: 'cutscene', plan, activityId: 'chores.dishwash', returnToPop: 'kitchen' });
      return;
    }
    ui.openStage({
      kind: 'dishwash',
      dirtyCount: v.dishes,
      hasDishwasher: v.hasDishwasher,
      onScrubComplete: () => doWashDishes(true),
      onQuickWash: () => doWashDishes(false),
      returnToPop: 'kitchen',
    });
  }

  function finishHandsOn(score: number, garnishLabel: string) {
    if (!activeRecipe) return;
    const rec = activeRecipe;
    const mode = activeMode;
    activeRecipe = null;
    session.mutate((g) => {
      const out = executeCookRecipe(g, g.player.id, rec, score, mode);
      lastOutcome = out;
      if (out.ok) {
        lastCookedRecipe = rec;
        lastCookedMode = mode;
      }
      notice = out.ok ? `${out.message} (${garnishLabel})` : out.message;
      if (out.ok && mode === 'freestyle') mixIds = [];
      scrollTopNotice();
    });
  }

  function skipHandsOnToAuto() {
    if (!activeRecipe) return;
    const rec = activeRecipe;
    const mode = activeMode;
    activeRecipe = null;
    runAutoCook(rec, mode === 'freestyle' ? 'freestyle' : 'auto');
  }

  function runAutoCook(recipe: RecipeDef, mode: 'auto' | 'freestyle' = 'auto') {
    session.mutate((g) => {
      const out = executeCookRecipe(g, g.player.id, recipe, undefined, mode);
      lastOutcome = out;
      if (out.ok) {
        lastCookedRecipe = recipe;
        lastCookedMode = mode;
      }
      notice = out.message;
      if (out.ok && mode === 'freestyle') mixIds = [];
      scrollTopNotice();
    });
  }

  async function runSmartAutoCook() {
    const plan = v.smartPlan;
    if (!plan) return;
    if (plan.recipe) {
      runAutoCook(plan.recipe, plan.kind === 'freestyle' ? 'freestyle' : 'auto');
      return;
    }
    // Generic groceries bag fallback -> run core-life.cook cleanly
    if (v.cookActionKey) {
      const res = await session.perform(v.cookActionKey);
      notice = res.ok ? 'Cooked a hot meal from your groceries.' : (res.reason ?? 'Could not cook right now.');
    }
  }

  function doEatQuick(itemId: string) {
    session.mutate((g) => {
      const res = eatKitchenItem(g, g.player.id, itemId);
      notice = res.message;
      scrollTopNotice();
    });
  }

  function doDrinkWater() {
    session.mutate((g) => {
      const res = drinkWater(g, g.player.id);
      notice = res.message;
      scrollTopNotice();
    });
  }

  function doReheat() {
    session.mutate((g) => {
      const res = reheatLeftover(g, g.player.id);
      notice = res.message;
      scrollTopNotice();
    });
  }

  function doWashDishes(scrubbed = false) {
    session.mutate((g) => {
      const res = washKitchenDishes(g, g.player.id, g.player.location, { scrubbed });
      notice = res.message;
      if (res.ok) showSinkGame = false;
    });
  }

  function doStudyRecipe(recipeId: string) {
    session.mutate((g) => {
      const res = studyRecipe(g, g.player.id, recipeId, { source: 'cookbook' });
      notice = res.message;
    });
  }

  function doUnpackGroceries() {
    session.mutate((g) => {
      const res = unpackGroceriesBag(g, g.player.id);
      notice = res.message;
    });
  }

  function doAddMissingToList(recipe: RecipeDef) {
    session.mutate((g) => {
      const res = addRecipeMissingToGroceryList(g, g.player.id, recipe);
      notice = res.message;
    });
  }

  async function doAskAIChef() {
    if (!session.game || aiBusy) return;
    aiBusy = true;
    try {
      const idea = await askChefFridgeIdeas(session.game, session.game.player.id);
      if (idea) aiIdea = idea;
      else notice = 'Add a couple more ingredients to your fridge for an AI Chef idea!';
    } finally {
      aiBusy = false;
    }
  }

  function toggleMix(id: string) {
    if (mixIds.includes(id)) mixIds = mixIds.filter((x) => x !== id);
    else if (mixIds.length < 4) mixIds = [...mixIds, id];
  }

  function cookMixed(handsOn: boolean) {
    if (!session.game || v.validMix.length < 2) return;
    const picked = [...v.validMix];
    const rec = v.matchedMixRecipe && v.matchedMixKnown ? v.matchedMixRecipe : buildFreestyleRecipe(session.game, picked, mixDevice);
    const mode = v.matchedMixRecipe && v.matchedMixKnown ? 'auto' : 'freestyle';
    if (handsOn) startHandsOn(rec, mode === 'freestyle' ? 'freestyle' : 'minigame');
    else runAutoCook(rec, mode);
  }
</script>

<Pop title="Kitchen" sub={`Food ${v.foodNeed}% · Cooking Lv.${v.cookingLevel.level} · ${v.knownRecipes.length} known recipes`} wide>
  <div class="kitchen-shell" bind:this={shellEl}>
    {#if lastOutcome?.ok && !activeRecipe}
      {@const canRepeat = lastCookedRecipe && session.game ? checkRecipe(session.game, session.game.player.id, lastCookedRecipe).ok : false}
      <section class="served-card" aria-label="Freshly served meal">
        <div class="served-head">
          {#if lastCookedRecipe}
            <img class="served-thumb" src={resolveRecipeAsset(lastCookedRecipe).url} alt="" width="46" height="46" />
          {/if}
          <div>
            <span class="served-badge">
              {lastOutcome.tierLabel} · {lastOutcome.score}/100{lastOutcome.craftBonus ? ' · ★ Chef’s Craft' : ''}
            </span>
            <strong>{notice || lastOutcome.message}</strong>
            <small class="muted">
              +{lastOutcome.foodGain} food · +{lastOutcome.funGain} fun{lastOutcome.leftoversStored
                ? ` · +${lastOutcome.leftoversStored} leftover stashed in Fridge`
                : ''}{lastOutcome.justMastered
                ? ' · ★★★ Signature Dish Mastered!'
                : lastOutcome.discoveredRecipe
                  ? ` · ✦ Learned ${lastOutcome.discoveredRecipe.label}!`
                  : ''}
            </small>
          </div>
          <div class="row-btns">
            {#if canRepeat && lastCookedRecipe}
              <button
                type="button"
                class="primary sm"
                onclick={() =>
                  lastCookedMode === 'auto'
                    ? runAutoCook(lastCookedRecipe!, 'auto')
                    : startHandsOn(lastCookedRecipe!, lastCookedMode === 'freestyle' ? 'freestyle' : 'minigame')}
              >
                Cook again
              </button>
            {/if}
            <button
              type="button"
              class="ghost sm"
              onclick={() => {
                lastOutcome = null;
                notice = '';
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      </section>
    {:else if notice}
      <p class="notice" role="status">{notice}</p>
    {/if}

    <!-- Inline Dirty Sink Banner (only shown when dishes > 0) -->
    {#if v.dishes > 0 && !activeRecipe}
      <div class="sink-strip" class:urgent={v.dishes >= CLUTTERED_SINK_AT}>
        <span class="sink-text">
          <strong>{v.dishes} / {MAX_SINK_DISHES} dirty {v.dishes === 1 ? 'dish' : 'dishes'}</strong> in the sink
          {#if v.dishes >= MAX_SINK_DISHES}
            — wash up before cooking!{/if}
        </span>
        <div class="row-btns">
          <button type="button" class="ghost sm" onclick={() => doWashDishes(false)}>
            {v.hasDishwasher ? 'Load Dishwasher (2m)' : 'Quick wash (10m)'}
          </button>
          <button type="button" class="primary sm" onclick={startSinkStage}> Scrub hands-on </button>
        </div>
      </div>
    {/if}

    {#if activeRecipe && !ui.stage}
      <KitchenCounterGame
        recipe={activeRecipe}
        ingredients={activeCounterIngredients}
        sweetHalf={v.sweetHalf}
        onFinish={finishHandsOn}
        onSkipAuto={skipHandsOnToAuto}
        onCancel={() => (activeRecipe = null)}
      />
    {:else if showSinkGame && v.dishes > 0}
      <DishwashSinkGame
        dirtyCount={v.dishes}
        hasDishwasher={v.hasDishwasher}
        onScrubComplete={() => doWashDishes(true)}
        onQuickWash={() => doWashDishes(false)}
      />
    {:else}
      <!-- Wrapped 2-group Kitchen Navigation: tabs + utilities (zero desktop/mobile clipping) -->
      <div class="kitchen-nav-bar">
        <nav class="tabs" aria-label="Kitchen views">
          <button type="button" class:active={tab === 'now'} onclick={() => (tab = 'now')}>
            Cook Now ({v.fridgeIdeas.length + v.quickReadyRows.length})
          </button>
          <button type="button" class:active={tab === 'pantry'} onclick={() => (tab = 'pantry')}>
            Pantry &amp; Mix ({v.pantryRows.length})
          </button>
          <button type="button" class:active={tab === 'cookbook'} onclick={() => (tab = 'cookbook')}>
            Cookbook &amp; Gear ({v.knownRecipes.length})
          </button>
        </nav>
        <div class="tab-utils" role="group" aria-label="Kitchen shortcuts">
          <button type="button" class="ghost sm" onclick={doDrinkWater}>Drink water</button>
          <button type="button" class="ghost sm" onclick={() => ui.open('storage', null, { id: 'fridge' })}>Fridge &amp; Freezer…</button>
          <button
            type="button"
            class="ghost sm"
            onclick={() => session.setActivityMode(session.activityMode === 'auto' ? 'interactive' : 'auto')}
            title="Switch default between hands-on counter minigame (+bonus) and auto-cook (normal skill)"
          >
            {session.activityMode === 'auto' ? 'Mode: Auto' : 'Mode: Hands-on'}
          </button>
        </div>
      </div>

      {#if v.expiringSoon.length > 0 && tab === 'now'}
        <div class="expiry-strip" role="status">
          <span>
            <strong>Use soon or freeze:</strong>
            {v.expiringSoon
              .slice(0, 3)
              .map((e) => `${e.label} (${e.freshness}%)`)
              .join(', ')}
          </span>
          <button type="button" class="ghost sm" onclick={() => ui.open('storage', null, { id: 'fridge' })}>Move to Freezer…</button>
        </div>
      {/if}

      {#if tab === 'now'}
        <!-- 1. Ready Meals & Ideas From Your Fridge -->
        <section class="smart-meal" aria-label="Meal ideas from your fridge">
          <div class="smart-head">
            <div>
              <span class="meal-tag">{v.skillTierLabel} · Lv.{v.cookingLevel.level} · Ideas From Your Fridge</span>
              <h3>What sounds good right now?</h3>
            </div>
            <div class="row-btns">
              {#if v.smartPlan}
                <button type="button" class="primary sm" onclick={runSmartAutoCook}>Surprise me</button>
              {/if}
              {#if v.canBrowseWeb}
                <button type="button" class="ghost sm" onclick={() => ui.openBrowser('recipes.local')}>Recipes online…</button>
              {/if}
              {#if v.hasAI}
                <button type="button" class="ghost sm" disabled={aiBusy} onclick={doAskAIChef}>
                  {aiBusy ? 'Thinking…' : 'Ask AI Chef'}
                </button>
              {/if}
            </div>
          </div>

          {#if aiIdea || v.fridgeIdeas.length > 0}
            {@const ideas = aiIdea ? [aiIdea, ...v.fridgeIdeas.filter((x) => x.id !== aiIdea!.id)].slice(0, 3) : v.fridgeIdeas}
            <div class="ideas-grid">
              {#each ideas as idea (idea.id)}
                {@const mode = idea.recipe.tags?.includes('freestyle') ? 'freestyle' : 'auto'}
                {@const nBadges = topNutrientBadges(recipeNutrients(idea.recipe), 3)}
                {@const showGi = vitalsOf(session.game!, session.game!.player.id).diabetes.mode !== 'none'}
                {@const gi = showGi ? recipeGlycemicLoad(idea.recipe) : null}
                {@const mastery = recipeMasteryCount(session.game!, session.game!.player.id, idea.recipe.id)}
                <article class="idea-card" class:discovery={idea.isDiscovery}>
                  <div class="idea-top">
                    <span class="idea-badge">
                      {idea.badge}{#if mastery >= SIGNATURE_MASTERY_TARGET}
                        · ★★★ Signature{:else if mastery > 0}
                        · {'★'.repeat(mastery)}{/if}
                    </span>
                    <small class="muted">{idea.recipe.minutes}m · +{idea.recipe.food} food</small>
                  </div>
                  <div class="idea-dish-row">
                    <img class="dish-thumb" src={resolveRecipeAsset(idea.recipe).url} alt="" width="40" height="40" />
                    <strong>{idea.recipe.label}</strong>
                  </div>
                  {#if nBadges.length || gi}
                    <div class="nutr-chips">
                      {#each nBadges as nb (nb)}<span class="nutr-chip">{nb}</span>{/each}
                      {#if gi}<span class="nutr-chip gi-{gi.glycemic}">{gi.label}</span>{/if}
                    </div>
                  {/if}
                  <p class="idea-reason">{idea.reason}</p>
                  <div class="row-btns">
                    <button
                      type="button"
                      class="primary sm"
                      title="2× Cooking XP, +30% Food & Nutrition, Chef's Pride, and bonus leftover on 85+"
                      onclick={() => startHandsOn(idea.recipe, mode === 'freestyle' ? 'freestyle' : 'minigame')}
                    >
                      Cook hands-on ★
                    </button>
                    <button type="button" class="ghost sm" onclick={() => runAutoCook(idea.recipe, mode)}>Quick cook</button>
                  </div>
                </article>
              {/each}
            </div>
          {:else}
            <p class="muted">
              {#if v.dishes >= MAX_SINK_DISHES}
                Wash the dirty dishes in the sink first, then you can cook again.
              {:else}
                Your fridge is bare — visit Corner Market or look up recipes online to build your Grocery List!
              {/if}
            </p>
          {/if}

          {#if v.otherReadyRecipes.length > 0}
            <div class="more-ready-wrap">
              <button type="button" class="ghost sm" onclick={() => (showMoreReady = !showMoreReady)}>
                {showMoreReady ? 'Hide' : 'Show'}
                {v.otherReadyRecipes.length} more ready recipe{v.otherReadyRecipes.length === 1 ? '' : 's'}
              </button>
              {#if showMoreReady}
                <div class="compact-recipes">
                  {#each v.otherReadyRecipes as r (r.recipe.id)}
                    <div class="compact-row">
                      <div>
                        <strong>{r.recipe.label}</strong>
                        <small>{r.recipe.category} · {r.recipe.minutes}m · +{r.recipe.food} food</small>
                      </div>
                      <div class="row-btns">
                        <button type="button" class="primary sm" onclick={() => startHandsOn(r.recipe, 'minigame')}>Hands-on ★</button>
                        <button type="button" class="ghost sm" onclick={() => runAutoCook(r.recipe, 'auto')}>Quick</button>
                      </div>
                    </div>
                  {/each}
                </div>
              {/if}
            </div>
          {/if}
        </section>

        <!-- 2. Quick Bites & Simple 1-Ingredient Meals -->
        {#if v.quickReadyRows.length > 0}
          <section class="section-block" aria-label="Quick bites and simple single-ingredient meals">
            <div class="sec-row">
              <h4 class="sec-head">Quick Bites &amp; Simple 1-Ingredient Meals</h4>
              <small class="muted">Reheat leftovers, eat a snack, or cook any single staple hands-on with optional seasonings</small>
            </div>
            <div class="pantry-grid">
              {#each v.quickReadyRows as item (item.id)}
                {@const seasonOpen = seasonOpenFor === item.id}
                {@const ingBadges = topNutrientBadges(itemNutrients(item.id), 2)}
                <article class="pantry-item">
                  <div class="item-top">
                    <img src={item.thumb} alt="" width="34" height="34" />
                    <div class="item-title">
                      <strong>{item.singleRecipe ? item.singleRecipe.label : item.label} <span class="qty">×{item.qty}</span></strong>
                      {#if ingBadges.length}
                        <div class="nutr-chips">
                          {#each ingBadges as nb (nb)}<span class="nutr-chip">{nb}</span>{/each}
                        </div>
                      {/if}
                      <small>
                        {#if item.isLeftover}
                          Ready to reheat · +46 food · 6m
                        {:else if item.isGroceries}
                          Starter bag · unpack into fresh ingredients
                        {:else if item.singleRecipe}
                          {item.singleRecipe.minutes}m · +{item.singleRecipe.food} food{item.pickedSeasonings.length
                            ? ` · +${item.pickedSeasonings.length} seasoning${item.pickedSeasonings.length > 1 ? 's' : ''}`
                            : ' · simple meal'}
                          {#if !item.singleOk && item.singleReason}
                            · {item.singleReason}
                          {/if}
                        {:else if item.canEatNow}
                          Ready to eat · +{item.eatFood} food
                        {/if}
                      </small>
                    </div>
                  </div>

                  {#if seasonOpen && item.availableSeasonings.length > 0}
                    <div class="season-tray" aria-label="Optional pantry seasonings">
                      <small class="muted">Add up to 2 pantry boosters (house spices are always free in Hands-on):</small>
                      <div class="season-chips">
                        {#each item.availableSeasonings as s (s.id)}
                          {@const picked = item.pickedSeasonings.includes(s.id)}
                          <button
                            type="button"
                            class="season-chip"
                            class:active={picked}
                            disabled={!picked && item.pickedSeasonings.length >= 2}
                            onclick={() => toggleSeasoning(item.id, s.id)}
                          >
                            {picked ? '✓ ' : '+ '}{s.short} (+{s.food})
                          </button>
                        {/each}
                      </div>
                    </div>
                  {/if}

                  <div class="item-actions">
                    {#if item.isLeftover}
                      <button type="button" class="primary sm" onclick={doReheat}>Reheat (6m)</button>
                    {:else if item.isGroceries}
                      <button type="button" class="primary sm" onclick={doUnpackGroceries}>Unpack bag (3m)</button>
                    {:else}
                      {#if item.singleRecipe}
                        <button
                          type="button"
                          class="primary sm"
                          disabled={!item.singleOk}
                          title={item.singleReason ?? 'Cook hands-on with optional house spices'}
                          onclick={() => startHandsOn(item.singleRecipe!, 'minigame')}
                        >
                          Hands-on ★
                        </button>
                        <button
                          type="button"
                          class="ghost sm"
                          disabled={!item.singleOk}
                          title={item.singleReason ?? `Quick cook (${item.singleRecipe.minutes}m)`}
                          onclick={() => runAutoCook(item.singleRecipe!, 'auto')}
                        >
                          Quick ({item.singleRecipe.minutes}m)
                        </button>
                        {#if item.availableSeasonings.length > 0}
                          <button
                            type="button"
                            class="mix-pill"
                            class:active={seasonOpen || item.pickedSeasonings.length > 0}
                            onclick={() => (seasonOpenFor = seasonOpen ? null : item.id)}
                          >
                            {item.pickedSeasonings.length ? `Season (${item.pickedSeasonings.length})` : '+ Season'}
                          </button>
                        {/if}
                      {/if}
                      {#if item.canEatNow}
                        <button type="button" class={item.singleRecipe ? 'ghost sm' : 'primary sm'} onclick={() => doEatQuick(item.id)}>
                          Eat now
                        </button>
                      {/if}
                    {/if}
                  </div>
                </article>
              {/each}
            </div>
          </section>
        {/if}
      {:else if tab === 'pantry'}
        <!-- Tab 2: Pantry Stock & Mix Builder -->
        <section class="section-block" aria-label="Your pantry and ingredient combiner">
          <div class="sec-row">
            <h4 class="sec-head">Pantry, Fridge &amp; Mix Builder</h4>
            <small class="muted">Tick + Mix on 2–4 items to discover or invent a dish, or cook any single staple solo</small>
          </div>

          {#if v.validMix.length >= 2}
            <div class="mix-bar">
              <div class="mix-info">
                <strong>
                  Mixing {v.validMix.map((id) => session.game?.content.items.get(id)?.label ?? id).join(' + ')}
                </strong>
                {#if v.matchedMixRecipe}
                  <small class="good-text">
                    {v.matchedMixKnown
                      ? `Matches known recipe: ${v.matchedMixRecipe.label}`
                      : `✦ Spark of inspiration — cooking this will discover a new recipe!`}
                  </small>
                {:else}
                  <small class="muted">Custom home-cooked dish (skill-based quality)</small>
                {/if}
              </div>
              <div class="row-btns">
                {#if v.cookDevices.length > 1}
                  <select class="device-select" aria-label="Cooking device" bind:value={mixDevice}>
                    {#each v.cookDevices as dev (dev)}
                      <option value={dev}>{APPLIANCE_LABELS[dev] ?? dev}</option>
                    {/each}
                  </select>
                {/if}
                <button type="button" class="primary sm" disabled={v.dishes >= MAX_SINK_DISHES} onclick={() => cookMixed(true)}>
                  Cook hands-on ★
                </button>
                <button type="button" class="ghost sm" disabled={v.dishes >= MAX_SINK_DISHES} onclick={() => cookMixed(false)}>Quick cook</button>
                <button type="button" class="ghost sm" onclick={() => (mixIds = [])}>Clear</button>
              </div>
            </div>
          {:else if v.validMix.length === 1}
            <p class="muted">Pick 1 more item with <strong>+ Mix</strong> to combine them into a meal.</p>
          {/if}

          {#if v.pantryRows.length === 0}
            <p class="empty-soft">Your pantry and pockets are empty right now. Visit Corner Market to stock up!</p>
          {:else}
            <div class="pantry-grid">
              {#each v.pantryRows as item (item.id)}
                {@const isMixed = v.validMix.includes(item.id)}
                {@const seasonOpen = seasonOpenFor === item.id}
                {@const ingBadges = topNutrientBadges(itemNutrients(item.id), 2)}
                {@const showGi = vitalsOf(session.game!, session.game!.player.id).diabetes.mode !== 'none'}
                {@const gi = showGi ? itemGlycemicLoad(item.id) : null}
                <article class="pantry-item" class:selected={isMixed}>
                  <div class="item-top">
                    <img src={item.thumb} alt="" width="34" height="34" />
                    <div class="item-title">
                      <strong>
                        {item.label} <span class="qty">×{item.qty}</span>
                        {#each item.sources as src (src)}<span class="src-pill">{src}</span>{/each}
                      </strong>
                      {#if ingBadges.length || (gi && gi.carbsGrams > 0)}
                        <div class="nutr-chips">
                          {#each ingBadges as nb (nb)}<span class="nutr-chip">{nb}</span>{/each}
                          {#if gi && gi.carbsGrams > 0}<span class="nutr-chip gi-{gi.glycemic}">{gi.label}</span>{/if}
                        </div>
                      {/if}
                      <small>
                        {#if item.isLeftover}
                          Ready to reheat · +46 food · 6m
                        {:else if item.isGroceries}
                          Starter bag · unpack into real ingredients!
                        {:else if item.singleRecipe}
                          Simple meal: {item.singleRecipe.label} ({item.singleRecipe.minutes}m · +{item.singleRecipe.food} food)
                        {:else if item.canEatNow}
                          Ready to eat · +{item.eatFood} food
                        {:else}
                          Cooking ingredient · use in recipes or + Mix
                        {/if}
                      </small>
                    </div>
                  </div>

                  {#if seasonOpen && item.availableSeasonings.length > 0}
                    <div class="season-tray" aria-label="Optional pantry seasonings">
                      <small class="muted">Optional pantry boosters (up to 2):</small>
                      <div class="season-chips">
                        {#each item.availableSeasonings as s (s.id)}
                          {@const picked = item.pickedSeasonings.includes(s.id)}
                          <button
                            type="button"
                            class="season-chip"
                            class:active={picked}
                            disabled={!picked && item.pickedSeasonings.length >= 2}
                            onclick={() => toggleSeasoning(item.id, s.id)}
                          >
                            {picked ? '✓ ' : '+ '}{s.short} (+{s.food})
                          </button>
                        {/each}
                      </div>
                    </div>
                  {/if}

                  <div class="item-actions">
                    {#if item.isLeftover}
                      <button type="button" class="primary sm" onclick={doReheat}>Reheat (6m)</button>
                    {:else if item.isGroceries}
                      <button type="button" class="primary sm" onclick={doUnpackGroceries}>Unpack bag (3m)</button>
                    {:else}
                      {#if item.canMix}
                        <button type="button" class="mix-pill" class:active={isMixed} onclick={() => toggleMix(item.id)}>
                          {isMixed ? '✓ Mixing' : '+ Mix'}
                        </button>
                      {/if}
                      {#if item.singleRecipe}
                        <button
                          type="button"
                          class="primary sm"
                          disabled={!item.singleOk}
                          title={item.singleReason ?? 'Cook hands-on with optional house spices'}
                          onclick={() => startHandsOn(item.singleRecipe!, 'minigame')}
                        >
                          Hands-on ★
                        </button>
                        <button
                          type="button"
                          class="ghost sm"
                          disabled={!item.singleOk}
                          title={item.singleReason ?? `Quick cook (${item.singleRecipe.minutes}m)`}
                          onclick={() => runAutoCook(item.singleRecipe!, 'auto')}
                        >
                          Quick ({item.singleRecipe.minutes}m)
                        </button>
                        {#if item.availableSeasonings.length > 0}
                          <button type="button" class="ghost sm" onclick={() => (seasonOpenFor = seasonOpen ? null : item.id)}>
                            {item.pickedSeasonings.length ? `Season (${item.pickedSeasonings.length})` : '+ Season'}
                          </button>
                        {/if}
                      {:else if item.canEatNow}
                        <button type="button" class="primary sm" onclick={() => doEatQuick(item.id)}>Eat now</button>
                      {/if}
                    {/if}
                  </div>
                </article>
              {/each}
            </div>
          {/if}
        </section>
      {:else}
        <!-- Tab 3: Cookbook, Grocery List & Kitchen Devices -->
        {#if v.groceryListEntries.length > 0}
          <section class="grocery-list-card" aria-label="Your grocery list">
            <div class="sec-row">
              <div>
                <h4 class="sec-head">Your Grocery List ({v.groceryListEntries.length} · ~{money(v.groceryListTotal)})</h4>
                <small class="muted">Ready to buy in 1 click next time you visit Corner Market.</small>
              </div>
              <button type="button" class="ghost sm" onclick={() => session.mutate((g) => clearGroceryList(g, g.player.id))}>Clear list</button>
            </div>
            <div class="ing-list">
              {#each v.groceryListEntries as entry (entry.id)}
                <button
                  type="button"
                  class="ing-chip list-chip"
                  title="Remove from Grocery List"
                  onclick={() => session.mutate((g) => removeFromGroceryList(g, g.player.id, entry.id))}
                >
                  {entry.qty > 1 ? `${entry.qty}× ` : ''}{entry.label} · {money(entry.price * entry.qty)} ×
                </button>
              {/each}
            </div>
          </section>
        {/if}

        <section class="section-block" aria-label="Your known recipes">
          <h4 class="sec-head">Your Known Recipes ({v.knownRecipes.length})</h4>
          <div class="recipe-grid">
            {#each v.knownRecipes as r (r.recipe.id)}
              <article class="recipe-card" class:ready={r.check.ok}>
                <div class="card-head">
                  <strong>{r.recipe.label}</strong>
                  <span class="cat-badge">{r.recipe.category}</span>
                </div>
                <p class="muted">
                  {r.recipe.minutes}m · +{r.recipe.food} food{r.recipe.portions && r.recipe.portions > 1 ? ` · ${r.recipe.portions} portions` : ''}
                </p>
                <div class="ing-list">
                  {#each r.ingredients as ing (ing.id)}
                    <span class="ing-chip" class:have={ing.have >= ing.need}>{ing.have >= ing.need ? '✓ ' : ''}{ing.label}</span>
                  {/each}
                </div>
                {#if r.check.ok}
                  <div class="row-btns">
                    <button type="button" class="primary sm" onclick={() => runAutoCook(r.recipe, 'auto')}>Auto-cook</button>
                    <button type="button" class="ghost sm" onclick={() => startHandsOn(r.recipe, 'minigame')}>Hands-on</button>
                  </div>
                {:else}
                  <small class="muted">{r.check.reason}</small>
                  {#if r.check.missingIngredients.length > 0}
                    <button type="button" class="ghost sm" onclick={() => doAddMissingToList(r.recipe)}> + Add missing to Grocery List </button>
                  {/if}
                {/if}
              </article>
            {/each}
          </div>
        </section>

        <!-- Collapsible Cookbook for learning new recipes -->
        <div class="collapsible-wrap">
          <button type="button" class="ghost toggle-btn" onclick={() => (showCookbook = !showCookbook)}>
            {showCookbook ? 'Hide' : 'Open'} Cookbook — Learn New Recipes ({v.unknownRecipes.length} to discover)
          </button>
          {#if showCookbook}
            <div class="recipe-grid">
              {#each v.unknownRecipes as r (r.recipe.id)}
                <article class="recipe-card">
                  <div class="card-head">
                    <strong>{r.recipe.label}</strong>
                    <span class="cat-badge">{r.recipe.category}</span>
                  </div>
                  <p class="muted">{r.recipe.description}</p>
                  <button type="button" class="ghost sm" onclick={() => doStudyRecipe(r.recipe.id)}> Study &amp; Learn (15m · +Cooking) </button>
                </article>
              {/each}
            </div>
          {/if}
        </div>

        <!-- Collapsible Culinary Mastery Tree -->
        <div class="collapsible-wrap">
          <button type="button" class="ghost toggle-btn" onclick={() => (showCulinaryTree = !showCulinaryTree)}>
            {showCulinaryTree ? 'Hide' : 'Open'} Culinary Mastery Skill Tree
          </button>
          {#if showCulinaryTree}
            <SkillTreeExplorer domain="culinary" />
          {/if}
        </div>

        <!-- Compact Appliances Strip -->
        <section class="section-block" aria-label="Kitchen appliances">
          <h4 class="sec-head">Kitchen Devices</h4>
          <div class="device-strip">
            {#each v.allAppliances as dev (dev.tag)}
              <span class="dev-pill" class:owned={dev.owned}>
                {dev.owned ? '✓ ' : ''}{dev.label}
              </span>
            {/each}
          </div>
        </section>
      {/if}
    {/if}
  </div>
</Pop>

<style>
  .kitchen-shell {
    display: grid;
    gap: 0.78rem;
  }
  .more-ready-wrap {
    display: grid;
    gap: 0.45rem;
    justify-items: start;
  }
  .season-tray {
    padding: 0.45rem 0.55rem;
    border-radius: 8px;
    border: 1px dashed var(--line);
    background: var(--sunken);
    display: grid;
    gap: 0.32rem;
  }
  .season-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .season-chip {
    padding: 0.2rem 0.48rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
  }
  .season-chip.active {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 18%, var(--raised));
  }
  .season-chip:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .served-card,
  .grocery-list-card {
    padding: 0.65rem 0.8rem;
    border-radius: 11px;
    border: 1px solid color-mix(in srgb, var(--good, #4ade80) 55%, var(--line));
    background: color-mix(in srgb, var(--good, #4ade80) 10%, var(--raised));
    display: grid;
    gap: 0.4rem;
  }
  .served-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
  }
  .served-head div {
    display: grid;
    gap: 0.14rem;
  }
  .served-thumb,
  .dish-thumb {
    border-radius: 8px;
    border: 1px solid var(--line);
    object-fit: cover;
    flex-shrink: 0;
  }
  .idea-dish-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .src-pill {
    display: inline-block;
    margin-left: 0.25rem;
    padding: 0.04rem 0.34rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    font-size: 0.62rem;
    font-weight: 600;
    vertical-align: middle;
  }
  .served-badge {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--good, #86efac);
    font-weight: 700;
  }
  .list-chip {
    cursor: pointer;
    color: var(--paper);
  }
  .list-chip:hover {
    border-color: var(--sodium);
  }
  .notice {
    margin: 0;
    padding: 0.5rem 0.75rem;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--sodium) 55%, var(--line));
    background: color-mix(in srgb, var(--sodium) 12%, var(--raised));
    font-size: var(--t-sm);
  }
  .sink-strip {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.5rem 0.7rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--sunken);
    font-size: var(--t-xs);
  }
  .sink-strip.urgent {
    border-color: var(--bad, #f87171);
    background: color-mix(in srgb, var(--bad, #f87171) 12%, var(--sunken));
  }
  .expiry-strip {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding: 0.42rem 0.72rem;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--warn) 55%, var(--line));
    background: color-mix(in srgb, var(--warn) 10%, var(--sunken));
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .expiry-strip strong {
    color: var(--warn);
    margin-right: 0.25rem;
  }
  .kitchen-nav-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem 0.6rem;
    padding-bottom: 0.45rem;
    border-bottom: 1px solid var(--line);
  }
  .tabs {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
    align-items: center;
  }
  .tab-utils {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
    align-items: center;
  }
  .tabs button {
    flex: none;
    white-space: nowrap;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 9px;
    padding: 0.36rem 0.68rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .tabs button.active {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .smart-meal {
    border: 1px solid color-mix(in srgb, var(--sodium) 55%, var(--line));
    background: color-mix(in srgb, var(--sodium) 7%, var(--raised));
    border-radius: 12px;
    padding: 0.78rem 0.85rem;
    display: grid;
    gap: 0.65rem;
  }
  .ideas-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 0.5rem;
  }
  .idea-card {
    border: 1px solid var(--line);
    background: var(--raised);
    border-radius: 10px;
    padding: 0.6rem 0.68rem;
    display: grid;
    gap: 0.35rem;
    align-content: space-between;
  }
  .idea-card.discovery {
    border-color: color-mix(in srgb, var(--sodium) 65%, var(--line));
  }
  .idea-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.35rem;
  }
  .idea-badge {
    font-size: 0.68rem;
    font-weight: 700;
    color: var(--sodium);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .idea-reason {
    margin: 0;
    font-size: 0.73rem;
    color: var(--ink-dim);
    line-height: 1.35;
  }
  .smart-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.65rem;
  }
  .meal-tag {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--sodium);
    font-weight: 700;
  }
  .smart-head h3 {
    margin: 0.1rem 0 0.15rem;
    font-size: 1.05rem;
  }
  .section-block {
    display: grid;
    gap: 0.5rem;
  }
  .sec-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .sec-head {
    margin: 0;
    font-size: 0.9rem;
    color: var(--paper);
  }
  .pantry-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(235px, 1fr));
    gap: 0.5rem;
  }
  .pantry-item {
    border: 1px solid var(--line);
    background: var(--raised);
    border-radius: 11px;
    padding: 0.55rem 0.65rem;
    display: grid;
    gap: 0.45rem;
    align-content: space-between;
  }
  .pantry-item.selected {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 11%, var(--raised));
  }
  .item-top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .item-top img {
    border-radius: 7px;
    flex: none;
  }
  .item-title {
    display: grid;
    line-height: 1.25;
  }
  .item-title strong {
    font-size: var(--t-xs);
  }
  .item-title .qty {
    color: var(--ink-dim);
    font-weight: 600;
  }
  .item-title small {
    font-size: 0.71rem;
    color: var(--ink-dim);
  }
  .item-actions,
  .row-btns {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
    align-items: center;
  }
  .mix-pill {
    border: 1px dashed var(--line);
    background: var(--sunken);
    color: var(--ink-dim);
    border-radius: 999px;
    padding: 0.24rem 0.55rem;
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
  }
  .mix-pill:hover,
  .mix-pill.active {
    border-style: solid;
    border-color: var(--sodium);
    color: var(--paper);
    background: color-mix(in srgb, var(--sodium) 18%, var(--sunken));
  }
  .mix-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.6rem;
    padding: 0.6rem 0.75rem;
    border-radius: 11px;
    border: 1px solid color-mix(in srgb, var(--sodium) 65%, var(--line));
    background: color-mix(in srgb, var(--sodium) 12%, var(--raised));
  }
  .mix-info {
    display: grid;
    gap: 0.15rem;
    font-size: var(--t-xs);
  }
  .good-text {
    color: var(--good, #86efac);
  }
  .device-select {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 8px;
    padding: 0.3rem 0.5rem;
    font-size: var(--t-xs);
  }
  .compact-recipes {
    display: grid;
    gap: 0.4rem;
  }
  .compact-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.5rem 0.7rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--raised);
  }
  .compact-row div:first-child {
    display: grid;
    gap: 0.1rem;
  }
  .compact-row strong {
    font-size: var(--t-xs);
  }
  .compact-row small {
    font-size: 0.72rem;
    color: var(--ink-dim);
  }
  .recipe-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 0.55rem;
  }
  .recipe-card {
    border: 1px solid var(--line);
    background: var(--raised);
    border-radius: 11px;
    padding: 0.65rem;
    display: grid;
    gap: 0.4rem;
    align-content: start;
  }
  .recipe-card.ready {
    border-color: color-mix(in srgb, var(--sodium) 55%, var(--line));
  }
  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.4rem;
  }
  .cat-badge {
    font-size: 0.7rem;
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--ink-dim);
  }
  .ing-list,
  .device-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .ing-chip,
  .dev-pill {
    font-size: 0.72rem;
    padding: 0.14rem 0.46rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--ink-dim);
  }
  .ing-chip.have,
  .dev-pill.owned {
    border-color: color-mix(in srgb, var(--good, #4ade80) 55%, var(--line));
    color: var(--good, #86efac);
  }
  .collapsible-wrap {
    display: grid;
    gap: 0.5rem;
    padding-top: 0.35rem;
    border-top: 1px solid var(--line);
  }
  .toggle-btn {
    justify-self: start;
  }
  .muted {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--ink-dim);
  }
  .empty-soft {
    margin: 0;
    padding: 0.65rem 0.75rem;
    border-radius: 10px;
    border: 1px dashed var(--line);
    font-size: var(--t-xs);
    color: var(--ink-dim);
  }
  button.primary {
    background: var(--sodium);
    color: #171b24;
    border: 0;
    border-radius: 9px;
    padding: 0.44rem 0.85rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  button.ghost {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 9px;
    padding: 0.4rem 0.75rem;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  button.primary.sm,
  button.ghost.sm {
    padding: 0.28rem 0.62rem;
    font-size: 0.74rem;
  }
  button.primary:disabled,
  button.ghost:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  button.ghost:hover:not(:disabled) {
    border-color: var(--sodium);
  }
  .nutr-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.22rem;
    margin: 0.14rem 0;
  }
  .nutr-chip {
    display: inline-block;
    padding: 0.05rem 0.36rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--good);
    font-size: 0.66rem;
    font-weight: 700;
  }
  .nutr-chip.gi-medium {
    color: var(--sodium);
  }
  .nutr-chip.gi-high {
    color: var(--warn);
  }
  .kitchen-shell :is(button, select):focus-visible {
    outline: 2px solid var(--sodium);
    outline-offset: 2px;
  }
  @media (max-width: 640px) {
    .ideas-grid,
    .pantry-grid,
    .recipe-grid {
      grid-template-columns: 1fr;
    }
    .kitchen-shell {
      gap: 0.5rem;
    }
    button {
      max-width: 100%;
    }
  }
  @media (max-height: 460px) {
    .ideas-grid,
    .pantry-grid,
    .recipe-grid {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: var(--touch-min, 44px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .kitchen-shell * {
      scroll-behavior: auto;
      transition: none;
    }
  }
</style>
