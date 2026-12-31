<script lang="ts">
  import {
    acquireStepStool,
    advanceKitchenGatherStep,
    availableCookMethodsForWorld,
    carryPlateToTable,
    closeAjarFridge,
    cookSensoryStageOf,
    dirtyDishesAt,
    dishwareStateOf,
    eatKitchenItem,
    eatPlatedMeal,
    economyRealismOf,
    focusFoodStorageLive,
    foodSourcesGroupedOf,
    fridgeShelvesOf,
    grabCleanPlate,
    isRawIllnessRiskItem,
    isSparklingKitchen,
    kitchenEraLabelsOf,
    kitchenLiveOf,
    kitchenReachOf,
    liveInteractionOf,
    performSinkCare,
    pickUpPlatedMealToWalk,
    plateKitchenMeal,
    prepMethodsForWorld,
    qualityTierOf,
    quickFinishKitchenCook,
    recipesOf,
    recommendedPrepMethodsFor,
    resolveMidCookDash,
    selectKitchenRecipeGuide,
    setAutoGrabPlate,
    setKitchenBurnerLevel,
    setKitchenCookingStyle,
    setKitchenCookMethod,
    setKitchenPortions,
    setKitchenPrepMethod,
    sharePlatedMeal,
    startKitchenGatherAndCook,
    startKitchenPrep,
    startKitchenStove,
    startLiveInteraction,
    startSinkDishwashLive,
    stepKitchenPrep,
    stepKitchenStove,
    stepSinkDishwashLive,
    suggestCookingStyleFor,
    suggestKitchenActionsFor,
    takePlatedBite,
    tickKitchenLiveHeat,
    toggleFridgePick,
    unpackGroceriesBag,
    walkAwayFromKitchen,
    washKitchenDishes,
    type BurnerLevel,
    type CookingStyle,
    type CookMethod,
    type KitchenSuggestion,
    type MealPortions,
    type PrepMethod,
    type SinkWashAction,
  } from '@lifesim/bundled';
  import WorldStationCard from './WorldStationCard.svelte';
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import { atmosphereAudio } from '../../lib/world/atmosphere-audio';

  const SEASONINGS: readonly { id: string; label: string }[] = [
    { id: 'salt', label: 'Salt' },
    { id: 'pepper', label: 'Pepper' },
    { id: 'herbs', label: 'Herbs' },
    { id: 'garlic', label: 'Garlic' },
  ];

  let notice = $state('');
  let noticeTone = $state<'ok' | 'warn'>('ok');
  let dockCollapsed = $state(false);
  let showAllStations = $state(false);
  let activeSourceTab = $state<string>('all');
  let needsPlatePrompt = $state(false);
  let lastAutoCollapse3d = false;
  let autoUnpackedOnce = false;
  let lastStage = '';

  $effect(() => {
    session.version;
    const g = session.game;
    const st = g ? kitchenLiveOf(g.world, g.player.id) : null;
    if (st && st.stage !== lastStage) {
      if (lastStage) notice = '';
      lastStage = st.stage;
    }
  });

  $effect(() => {
    session.version;
    const g = session.game;
    const in3dFpv = Boolean(g && liveInteractionOf(g.world, g.player.id)?.firstPerson && ui.worldViewMode === '3d');
    if (in3dFpv !== lastAutoCollapse3d) {
      lastAutoCollapse3d = in3dFpv;
      dockCollapsed = in3dFpv;
    }
  });

  // Gently auto-unpack starter groceries bag on first fridge open at home so Day 1 shelves hold real ingredients
  $effect(() => {
    session.version;
    const g = session.game;
    if (!g || autoUnpackedOnce) return;
    const st = kitchenLiveOf(g.world, g.player.id);
    if (!st || (st.stage !== 'fridge' && st.stage !== 'picker')) return;
    const me = g.player;
    if (!me.homeId || me.location !== me.homeId) return;
    const shelves = fridgeShelvesOf(g, me.id);
    const hasRealIng = shelves.some((item) => g.content.items.get(item.itemId)?.tags.includes('ingredient'));
    const hasGroceries = shelves.some((item) => item.itemId === 'groceries');
    autoUnpackedOnce = true;
    if (!hasRealIng && hasGroceries) {
      session.mutate((game) => {
        const res = unpackGroceriesBag(game, game.player.id);
        if (res.ok) say(`Stocked fridge from starter bag: ${res.items.join(', ')}.`);
      });
    }
  });

  // Gentle real-time heat tick while cooking (paused safely when game clock is paused or in Cold Plate mode)
  $effect(() => {
    session.version;
    const g = session.game;
    if (!g) return;
    const st = kitchenLiveOf(g.world, g.player.id);
    if (!st || st.stage !== 'stove' || st.cookMethod === 'cold-plate') return;
    const timer = setInterval(() => {
      if (session.clockConfig.paused || document.hidden) return;
      const curG = session.game;
      if (!curG) return;
      const curSt = kitchenLiveOf(curG.world, curG.player.id);
      if (!curSt || curSt.stage !== 'stove' || curSt.cookMethod === 'cold-plate') return;
      session.mutate((game) => {
        tickKitchenLiveHeat(game, game.player.id, 1.5);
      });
    }, 1500);
    return () => clearInterval(timer);
  });

  const view = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const state = kitchenLiveOf(g.world, g.player.id);
    if (!state) return null;
    const labels = kitchenEraLabelsOf(g.world);
    const prepMethods = prepMethodsForWorld(g.world);
    const cookMethods = availableCookMethodsForWorld(g.world);
    const recommendedPrepIds = new Set(recommendedPrepMethodsFor(g, state.pickedItems));
    const suggestions = suggestKitchenActionsFor(g, state.pickedItems);
    const styleSuggestion = suggestCookingStyleFor(g, g.player.id);
    const sensory = cookSensoryStageOf(state);
    const storageGroups = foodSourcesGroupedOf(g, g.player.id, state.placeId);
    const seenAll = new Set<string>();
    const allStorageItems = storageGroups.flatMap((grp) =>
      grp.items
        .filter((it) => {
          const key = `${grp.unit.id}:${it.itemId}`;
          if (seenAll.has(key)) return false;
          seenAll.add(key);
          return true;
        })
        .map((it) => ({ ...it, sourceId: grp.unit.id, sourceLabel: grp.unit.label })),
    );
    const itemLabelsById = new Map<string, string>();
    for (const it of allStorageItems) {
      if (!itemLabelsById.has(it.itemId)) itemLabelsById.set(it.itemId, it.label);
    }
    const mealStep =
      state.stage === 'prep'
        ? 2
        : state.stage === 'stove'
          ? 3
          : state.stage === 'plate' || state.stage === 'eat'
            ? 4
            : state.stage === 'sink'
              ? 5
              : 1;
    const dishware = dishwareStateOf(g.world, state.placeId);
    const sparkling = isSparklingKitchen(g.world, state.placeId);
    const activePrep = prepMethods.find((m) => m.id === (state.prepMethod ?? 'cutting-board')) ?? prepMethods[0]!;
    const activeCook = cookMethods.find((m) => m.id === (state.cookMethod ?? 'skillet')) ?? cookMethods[0]!;
    const shelves = fridgeShelvesOf(g, g.player.id);
    const recipes = recipesOf(g).slice(0, 14);
    const activeRecipe = state.recipeId ? recipes.find((r) => r.id === state.recipeId) : undefined;
    const neededIds = new Set(activeRecipe ? Object.keys(activeRecipe.ingredients) : []);
    const realism = economyRealismOf(g);
    const tier = qualityTierOf(state.qualityScore);
    const dirtyCount = dirtyDishesAt(g, state.placeId);
    const effectiveIds = state.pickedItems.length > 0 ? state.pickedItems : shelves.slice(0, 1).map((s) => s.itemId);
    const hasRawRisk = effectiveIds.some((id) => isRawIllnessRiskItem(g, id));
    const is3dView = ui.worldViewMode === '3d' || ui.worldViewMode === '2.5d';
    const savedChibi = is3dView && typeof localStorage !== 'undefined' ? localStorage.getItem('lifesim.world.chibi3d') : null;
    const isChibiView = is3dView
      ? savedChibi === 'anime' ||
        savedChibi === 'chibi' ||
        savedChibi === 'on' ||
        (savedChibi !== 'regular' &&
          savedChibi !== 'off' &&
          (g.world.flags.castStyle === 'chibi-rounded' || g.world.flags.castStyle === 'chibi-compact'))
      : g.world.flags.castStyle === 'chibi-rounded' || g.world.flags.castStyle === 'chibi-compact';
    const reach = kitchenReachOf(g, g.player.id, {
      surfaceHeightM: state.stage === 'fridge' ? 0.96 : 0.91,
      isChibiView,
    });
    const spiceHint = state.panScorched
      ? 'SCORCHED!'
      : state.cookMethod === 'cold-plate' && !hasRawRisk
        ? 'Fresh & Safe Cold'
        : state.donenessPct < 50 && hasRawRisk
          ? 'Raw / Undercooked!'
          : state.heatPct > 105
            ? 'Burning!'
            : state.donenessPct >= 75 && state.seasoningIds.length >= 2 && state.qualityScore >= 85
              ? 'Well-Cooked & Spiced!'
              : state.seasoningIds.length === 0
                ? 'Unseasoned'
                : 'Cooking nicely';
    return {
      state,
      labels,
      prepMethods,
      recommendedPrepIds,
      suggestions,
      styleSuggestion,
      sensory,
      storageGroups,
      allStorageItems,
      itemLabelsById,
      mealStep,
      dishware,
      sparkling,
      cookMethods,
      activePrep,
      activeCook,
      shelves,
      recipes,
      activeRecipe,
      neededIds,
      realism,
      tier,
      dirtyCount,
      hasRawRisk,
      spiceHint,
      reach,
    };
  });

  function say(msg: string, tone: 'ok' | 'warn' = 'ok') {
    notice = msg;
    noticeTone = tone;
  }

  function pickRecipe(e: Event) {
    const id = (e.currentTarget as HTMLSelectElement).value || null;
    session.mutate((g) => {
      selectKitchenRecipeGuide(g, g.player.id, id, { autoPick: !!id });
    });
    atmosphereAudio.playFoley('clink');
    say(id ? 'Recipe guide highlighted on shelves.' : '');
  }

  function pickPortions(e: Event) {
    const val = Number((e.currentTarget as HTMLSelectElement).value);
    const p: MealPortions = val === 4 ? 4 : val === 2 ? 2 : 1;
    session.mutate((g) => {
      setKitchenPortions(g, g.player.id, p);
    });
    say(p === 4 ? 'Batch set: Family Feast (×4 servings).' : p === 2 ? 'Batch set: Share for Two (×2 servings).' : 'Batch set: Solo (×1).');
  }

  function doGetStepStool() {
    session.mutate((g) => {
      const res = acquireStepStool(g, g.player.id);
      say(res.message, res.ok ? 'ok' : 'warn');
    });
    atmosphereAudio.playFoley('clink');
  }

  function doUnpackGroceries() {
    session.mutate((g) => {
      const res = unpackGroceriesBag(g, g.player.id);
      say(res.message, res.ok ? 'ok' : 'warn');
    });
    atmosphereAudio.playFoley('clink');
  }

  function toggleItem(itemId: string) {
    session.mutate((g) => {
      toggleFridgePick(g, g.player.id, itemId, view?.state.recipeId);
    });
    atmosphereAudio.playFoley('clink');
  }

  function quickEat(itemId: string) {
    session.mutate((g) => {
      const res = eatKitchenItem(g, g.player.id, itemId);
      say(res.message, res.message.includes('spoiled') ? 'warn' : 'ok');
    });
    atmosphereAudio.playFoley('complete');
  }

  function pickPrepMethod(method: PrepMethod) {
    session.mutate((g) => {
      setKitchenPrepMethod(g, g.player.id, method);
    });
    atmosphereAudio.playFoley('clink');
  }

  function pickCookMethod(method: CookMethod) {
    session.mutate((g) => {
      setKitchenCookMethod(g, g.player.id, method);
    });
    atmosphereAudio.playFoley(method === 'cold-plate' ? 'clink' : 'sizzle');
  }

  function applySuggestion(s: KitchenSuggestion) {
    if (s.kind === 'plate-cold') {
      session.mutate((g) => {
        setKitchenPrepMethod(g, g.player.id, 'cold-plate');
        setKitchenCookMethod(g, g.player.id, 'cold-plate');
        startKitchenPrep(g, g.player.id, 'cold-plate');
      });
      atmosphereAudio.playFoley('clink');
      return;
    }
    if (s.kind === 'prep' && s.prepMethod) {
      session.mutate((g) => {
        if (s.cookMethod) setKitchenCookMethod(g, g.player.id, s.cookMethod);
        startKitchenPrep(g, g.player.id, s.prepMethod);
      });
      atmosphereAudio.playFoley('fridge-close');
      return;
    }
    if (s.cookMethod) {
      session.mutate((g) => {
        startKitchenStove(g, g.player.id, s.cookMethod);
      });
      atmosphereAudio.playFoley(s.cookMethod === 'oven' ? 'clink' : 'sizzle');
    }
  }

  function setBurner(level: BurnerLevel) {
    session.mutate((g) => {
      setKitchenBurnerLevel(g, g.player.id, level);
    });
    atmosphereAudio.playFoley(level === 'off' ? 'clink' : 'sizzle');
  }

  function doQuickFinish() {
    session.mutate((g) => {
      quickFinishKitchenCook(g, g.player.id);
    });
    atmosphereAudio.playFoley('complete');
    say('Golden & Ready! Plate whenever you like.');
  }

  function toPrep() {
    session.mutate((g) => {
      startKitchenPrep(g, g.player.id, view?.activePrep.id);
    });
    atmosphereAudio.playFoley('fridge-close');
  }

  function toStove() {
    const cm = view?.activeCook.id ?? 'skillet';
    if (cm === 'cold-plate') {
      doPlate();
      return;
    }
    session.mutate((g) => {
      startKitchenStove(g, g.player.id, cm);
    });
    atmosphereAudio.playFoley(cm === 'oven' ? 'clink' : 'sizzle');
  }

  function doPrepAction() {
    const verb = view?.activePrep.verb ?? 'chop';
    if (verb === 'plate-cold') {
      doPlate();
      return;
    }
    session.mutate((g) => {
      stepKitchenPrep(g, g.player.id, verb);
    });
    atmosphereAudio.playFoley(verb === 'rinse' ? 'splash' : verb === 'mix' ? 'clink' : 'chop');
  }

  function doSeason(id: string) {
    session.mutate((g) => {
      stepKitchenPrep(g, g.player.id, 'season', id);
    });
    atmosphereAudio.playFoley('clink');
  }

  function doStove(act: 'heat' | 'stir' | 'flip' | 'toggle-oven-door') {
    session.mutate((g) => {
      stepKitchenStove(g, g.player.id, act);
    });
    atmosphereAudio.playFoley(act === 'toggle-oven-door' ? 'clink' : act === 'heat' ? 'sizzle' : 'boil');
  }

  function doPlate(eatFromPan = false) {
    session.mutate((g) => {
      const res = plateKitchenMeal(g, g.player.id, eatFromPan ? { eatFromPan: true } : undefined);
      needsPlatePrompt = Boolean(res.needsPlate);
      say(res.notice, res.needsPlate || res.summary?.rawRisk || res.summary?.qualityKind === 'burnt' ? 'warn' : 'ok');
    });
    atmosphereAudio.playFoley('clink');
  }

  function doSelectSource(unitId: string) {
    activeSourceTab = unitId;
    if (unitId === 'all' || view?.state.stage === 'picker') return;
    session.mutate((g) => {
      focusFoodStorageLive(g, g.player.id, unitId);
    });
    atmosphereAudio.playFoley('clink');
  }

  function doToggleAutoGrab(e: Event) {
    const checked = (e.currentTarget as HTMLInputElement).checked;
    session.mutate((g) => {
      const placeId = view?.state.placeId ?? g.player.location;
      setAutoGrabPlate(g, placeId, checked);
    });
  }

  function doGrabCleanPlate() {
    session.mutate((g) => {
      const r = grabCleanPlate(g, g.player.id, view?.state.placeId);
      if (r.ok) needsPlatePrompt = false;
      say(r.notice, r.ok ? 'ok' : 'warn');
    });
    atmosphereAudio.playFoley('clink');
  }

  function pickCookingStyle(style: CookingStyle) {
    session.mutate((g) => {
      setKitchenCookingStyle(g, g.player.id, style);
    });
    atmosphereAudio.playFoley('clink');
  }

  function clearPickedItems() {
    const ids = [...(view?.state.pickedItems ?? [])];
    if (!ids.length) return;
    session.mutate((g) => {
      for (const id of ids) toggleFridgePick(g, g.player.id, id);
    });
    atmosphereAudio.playFoley('clink');
  }

  function doGatherAndCook(skipGather = false) {
    session.mutate((g) => {
      startKitchenGatherAndCook(g, g.player.id, { skipGather });
    });
    atmosphereAudio.playFoley('clink');
  }

  function doSkipGather() {
    session.mutate((g) => {
      advanceKitchenGatherStep(g, g.player.id, { skipAll: true });
    });
    atmosphereAudio.playFoley('clink');
  }

  function doResolveDash() {
    session.mutate((g) => {
      resolveMidCookDash(g, g.player.id);
    });
    atmosphereAudio.playFoley('sizzle');
  }

  function doCloseAjarFridge() {
    session.mutate((g) => {
      closeAjarFridge(g, g.player.id);
    });
    atmosphereAudio.playFoley('clink');
  }

  function doWalkAway() {
    session.mutate((g) => {
      walkAwayFromKitchen(g, g.player.id);
    });
  }

  function doPickUpPlate() {
    session.mutate((g) => {
      pickUpPlatedMealToWalk(g, g.player.id);
    });
    atmosphereAudio.playFoley('clink');
  }

  function toTable() {
    session.mutate((g) => {
      carryPlateToTable(g, g.player.id);
    });
    atmosphereAudio.playFoley('clink');
    say(`Carried plate to ${view?.labels.table ?? 'the table'}.`);
  }

  function doBite() {
    session.mutate((g) => {
      const res = takePlatedBite(g, g.player.id);
      say(res.notice, res.sick ? 'warn' : 'ok');
    });
    atmosphereAudio.playFoley('clink');
  }

  function doShare() {
    session.mutate((g) => {
      const res = sharePlatedMeal(g, g.player.id);
      say(res.notice, res.ok ? 'ok' : 'warn');
    });
    atmosphereAudio.playFoley('complete');
  }

  function doEat() {
    session.mutate((g) => {
      const res = eatPlatedMeal(g, g.player.id);
      say(res.notice, res.sick ? 'warn' : 'ok');
    });
    atmosphereAudio.playFoley('complete');
  }

  function doSinkStep(action: SinkWashAction) {
    session.mutate((g) => {
      const res = stepSinkDishwashLive(g, g.player.id, action);
      say(res.notice, res.ok ? 'ok' : 'warn');
    });
    atmosphereAudio.playFoley(action === 'put-away-dry' || action === 'stack' ? 'clink' : 'splash');
  }

  function toSink() {
    session.mutate((g) => {
      const placeId = view?.state.placeId ?? g.player.location;
      eatPlatedMeal(g, g.player.id);
      startSinkDishwashLive(g, g.player.id, placeId);
    });
    atmosphereAudio.playFoley('splash');
  }
</script>

{#if view}
  {@const st = view.state}
  {@const isPlanner = st.stage === 'picker'}
  {@const stageTitle =
    st.stage === 'picker'
      ? 'What would you like to cook?'
      : st.stage === 'gather'
        ? 'Gathering Ingredients'
        : st.stage === 'prep'
          ? view.activePrep.label
          : st.stage === 'stove'
            ? view.activeCook.label
            : view.labels[st.stage === 'fridge' ? 'coldStorage' : st.stage === 'eat' ? 'table' : st.stage]}
  {#snippet stagePill()}
    {#if st.stage === 'fridge' || isPlanner}
      <span class="ko-pill">{st.pickedItems.length}/5 picked · {view.dishware.cleanPlates} plate(s)</span>
    {:else if st.stage === 'gather'}
      <span class="ko-pill">{(st.gatherIndex ?? 0) + 1}/{st.gatherSteps?.length ?? 1} trips</span>
    {:else if st.stage === 'prep'}
      <span class="ko-pill" class:gold={Boolean(st.prepDone)}>
        {st.prepDone ? 'Ready ✓' : `${st.prepProgressPct ?? 0}%`} · {st.seasoningIds.length} spice(s)
      </span>
    {:else if st.stage === 'stove'}
      <span
        class="ko-pill"
        class:warn={view.sensory.stage === 'scorched' || view.sensory.stage === 'smoking' || (st.donenessPct < 50 && view.hasRawRisk)}
        class:gold={view.sensory.stage === 'ready'}
      >
        {view.sensory.label}
      </span>
    {:else if st.stage === 'plate'}
      <span class="ko-pill">{view.dirtyCount} dirty dish(es)</span>
    {:else if st.stage === 'eat' && st.platedMeal}
      <span class="ko-pill">{st.platedMeal.bitesLeft}/3 bites · {st.platedMeal.tierLabel}</span>
    {:else if st.stage === 'sink'}
      <span class="ko-pill" class:gold={view.sparkling}>
        {view.dishware.dirtyQueue?.length ?? view.dishware.dirtyPlates} dirty · {view.dishware.dryingPlates} wet · {view.dishware.cleanPlates} clean
      </span>
    {/if}
  {/snippet}
  {#snippet kitchenBody()}
    <ol class="ko-progress" data-testid="kitchen-progress-bar" aria-label="Meal progress">
      {#each ['Pick', 'Prep', 'Cook', 'Eat', 'Wash'] as stepLabel, idx (stepLabel)}
        {@const stepNum = idx + 1}
        <li class:active={view.mealStep === stepNum} class:done={view.mealStep > stepNum}>
          <span aria-hidden="true">{view.mealStep > stepNum ? '✓' : stepNum}.</span>
          {stepLabel}
        </li>
      {/each}
    </ol>
    {#if !isPlanner && (view.reach.needsStepStool || view.reach.actorHeightM >= 2.05)}
      <div class="ko-reach" class:warn={view.reach.blockedHighReach}>
        <span>{view.reach.note}</span>
        {#if view.reach.blockedHighReach}
          <button type="button" class="ko-eat" onclick={doGetStepStool}>Get Step-Stool</button>
        {/if}
      </div>
    {/if}
    {#if st.stage === 'gather'}
      <div class="ko-gather-list" data-testid="kitchen-gather-tracker">
        {#each st.gatherSteps ?? [] as step, i (step.unitId)}
          <div class="ko-gather-row" class:active={i === (st.gatherIndex ?? 0)} class:done={step.done}>
            <span>{step.done ? '✓' : i === (st.gatherIndex ?? 0) ? '→' : '·'} {step.label}</span>
            <small>{step.itemIds.length} item(s)</small>
          </div>
        {/each}
      </div>
      <div class="ko-row">
        <button type="button" class="primary" data-testid="kitchen-skip-gather-btn" onclick={doSkipGather}>Skip Gather</button>
        <button type="button" onclick={doWalkAway}>Cancel</button>
      </div>
    {:else if st.stage === 'fridge' || isPlanner}
      {#if view.sparkling}
        <div class="ko-reach" data-testid="sparkling-kitchen-badge">
          <span>Sparkling Kitchen active (+10% cooking quality &amp; joy!)</span>
        </div>
      {/if}
      {#if isPlanner}
        <div class="ko-style-box" data-testid="kitchen-style-selector">
          <div class="ko-row" role="group" aria-label="Cooking style">
            {#each [['mise-en-place', 'Mise en Place'], ['everyday', 'Everyday'], ['sloppy', 'Sloppy & Unfocused']] as const as [id, label] (id)}
              {@const activeStyle = (st.cookingStyle ?? view.styleSuggestion.style) === id}
              <button type="button" class="ko-item" class:picked={activeStyle} data-testid="kitchen-style-{id}" onclick={() => pickCookingStyle(id)}>
                {label}
              </button>
            {/each}
          </div>
          <small class="ko-muted">
            {st.styleOverridden ? 'Roleplay override' : `Suggested: ${view.styleSuggestion.label}`} · {view.styleSuggestion.reason}
          </small>
        </div>
      {/if}
      <div class="ko-row" role="tablist" aria-label="Food storage sources">
        <button
          type="button"
          class="ko-item"
          class:picked={activeSourceTab === 'all'}
          data-testid="storage-tab-all"
          onclick={() => doSelectSource('all')}
        >
          All ({view.allStorageItems.length})
        </button>
        {#each view.storageGroups as grp (grp.unit.id)}
          <button
            type="button"
            class="ko-item"
            class:picked={activeSourceTab === grp.unit.id}
            data-testid="storage-tab-{grp.unit.kind}"
            onclick={() => doSelectSource(grp.unit.id)}
          >
            {grp.unit.label} ({grp.items.length})
          </button>
        {/each}
      </div>
      <div class="ko-row">
        <label class="ko-check" title="Automatically grab a clean plate when plating (turn off for manual plate fetching)">
          <input type="checkbox" checked={view.dishware.autoGrabPlate} onchange={doToggleAutoGrab} data-testid="kitchen-autograb-plate" />
          <span>Auto-grab clean plate ({view.dishware.cleanPlates} clean)</span>
        </label>
      </div>
      <div class="ko-row">
        <select value={st.recipeId ?? ''} onchange={pickRecipe} aria-label="Recipe guide" data-testid="kitchen-recipe-select">
          <option value="">Free-form improv (pick anything)</option>
          {#each view.recipes as r (r.id)}
            <option value={r.id}>Guide: {r.label}</option>
          {/each}
        </select>
        <select
          class="ko-portions"
          value={String(st.portions ?? 1)}
          onchange={pickPortions}
          aria-label="Meal portions"
          data-testid="kitchen-portions-select"
        >
          <option value="1">Solo ×1</option>
          <option value="2">Share ×2</option>
          <option value="4">Feast ×4</option>
        </select>
      </div>
      {#if view.allStorageItems.length > 0}
        {@const visibleItems =
          activeSourceTab === 'all'
            ? view.allStorageItems
            : (view.storageGroups
                .find((g) => g.unit.id === activeSourceTab)
                ?.items.map((it) => ({
                  ...it,
                  sourceId: activeSourceTab,
                  sourceLabel: view.storageGroups.find((g) => g.unit.id === activeSourceTab)?.unit.label ?? it.shelf,
                })) ?? view.allStorageItems)}
        <div class="ko-shelves" class:ko-shelves-scroll={isPlanner}>
          {#each visibleItems as item (`${item.sourceId}:${item.itemId}`)}
            {@const picked = st.pickedItems.includes(item.itemId)}
            {@const needed = view.neededIds.has(item.itemId)}
            <div class="ko-chip-group">
              <button
                type="button"
                class="ko-item"
                class:picked
                class:needed
                data-testid="kitchen-shelf-item"
                onclick={() => toggleItem(item.itemId)}
              >
                <i class="ko-dot" style="background:{item.colorHex}"></i>
                <span>{item.label} ×{item.qty}</span>
                <small>{activeSourceTab === 'all' ? item.sourceLabel : item.shelf}</small>
              </button>
              {#if item.itemId === 'groceries'}
                <button type="button" class="ko-eat" onclick={doUnpackGroceries}>Unpack</button>
              {:else if item.readyToEat}
                <button type="button" class="ko-eat" onclick={() => quickEat(item.itemId)}>Eat</button>
              {/if}
            </div>
          {/each}
        </div>
      {:else}
        <p class="ko-muted">Empty shelves — you can still head to the stove or buy groceries.</p>
      {/if}
      {#if st.pickedItems.length > 0}
        <div class="ko-picked-summary" data-testid="kitchen-picked-summary">
          <span>Picked: {st.pickedItems.map((id) => view.itemLabelsById.get(id) ?? id).join(', ')}</span>
          <button type="button" class="ko-toggle" onclick={clearPickedItems}>Clear</button>
        </div>
      {/if}
      {#if view.suggestions.length > 0}
        <div class="ko-suggest-wrap">
          <span class="ko-muted">Best ways to make this:</span>
          <div class="ko-row" role="group" aria-label="Suggested actions">
            {#each view.suggestions as sg (sg.id)}
              <button
                type="button"
                class:primary={sg.primary}
                data-testid="kitchen-suggestion-btn"
                title={sg.reason}
                onclick={() => applySuggestion(sg)}
              >
                {sg.label}
              </button>
            {/each}
          </div>
        </div>
      {/if}
      {#if isPlanner}
        <div class="ko-row ko-planner-cta">
          <button type="button" class="primary" data-testid="kitchen-gather-cook-btn" onclick={() => doGatherAndCook(false)}>
            {(st.cookingStyle ?? view.styleSuggestion.style) === 'sloppy' ? 'Jump to Pan & Wing It' : 'Gather & Cook'}
          </button>
          <button type="button" data-testid="kitchen-skip-gather-btn" onclick={() => doGatherAndCook(true)}>Skip Gather</button>
        </div>
      {/if}
      <div class="ko-row">
        <button type="button" class="ko-toggle" data-testid="kitchen-more-stations-btn" onclick={() => (showAllStations = !showAllStations)}>
          {showAllStations ? 'Hide other stations' : 'More stations…'}
        </button>
      </div>
      {#if showAllStations}
        <div class="ko-row">
          <select
            value={view.activePrep.id}
            aria-label="Prep method"
            data-testid="kitchen-prep-method-select"
            onchange={(e) => pickPrepMethod((e.currentTarget as HTMLSelectElement).value as PrepMethod)}
          >
            {#each view.prepMethods as pm (pm.id)}
              <option value={pm.id}>Prep: {pm.label}</option>
            {/each}
          </select>
          <select
            value={view.activeCook.id}
            aria-label="Cooking method"
            data-testid="kitchen-cook-method-select"
            onchange={(e) => pickCookMethod((e.currentTarget as HTMLSelectElement).value as CookMethod)}
          >
            {#each view.cookMethods as cm (cm.id)}
              <option value={cm.id}>Cook: {cm.shortLabel}</option>
            {/each}
          </select>
        </div>
        <div class="ko-row">
          <button type="button" data-testid="kitchen-to-prep-btn" disabled={st.pickedItems.length === 0} onclick={toPrep}>
            Prep: {view.activePrep.label}
          </button>
          <button type="button" data-testid="kitchen-to-stove-btn" onclick={toStove}>
            {view.activeCook.id === 'cold-plate' ? 'Plate Cold Meal' : `Cook: ${view.activeCook.shortLabel}`}
          </button>
        </div>
      {/if}
    {:else if st.stage === 'prep'}
      {#if st.cookingStyle}
        <div class="ko-style-badge">
          <span>{st.cookingStyle === 'mise-en-place' ? 'Mise en Place' : st.cookingStyle === 'sloppy' ? 'Sloppy & Unfocused' : 'Everyday'}</span>
          {#if st.roleplayCaption}<small>{st.roleplayCaption}</small>{/if}
        </div>
      {/if}
      <div class="ko-meter" class:done={Boolean(st.prepDone)}>
        <span>{st.prepDone ? 'Prep Ready ✓' : `${view.activePrep.label} · ${st.prepProgressPct ?? 0}%`}</span>
        <div><i class="done" style="width:{Math.min(100, st.prepProgressPct ?? 0)}%"></i></div>
      </div>
      <div class="ko-row" role="group" aria-label="Prep method">
        {#each view.prepMethods.filter((pm) => showAllStations || view.recommendedPrepIds.has(pm.id) || pm.id === view.activePrep.id) as pm (pm.id)}
          <button type="button" class="ko-item" class:picked={view.activePrep.id === pm.id} onclick={() => pickPrepMethod(pm.id)}>
            {pm.label}
          </button>
        {/each}
        <button type="button" class="ko-toggle" onclick={() => (showAllStations = !showAllStations)}>
          {showAllStations ? 'Less' : 'More…'}
        </button>
      </div>
      <div class="wsc-tiles">
        <button
          type="button"
          class="wsc-tile primary"
          data-testid="kitchen-chop-btn"
          disabled={Boolean(st.prepDone) && view.activePrep.verb !== 'plate-cold'}
          onclick={doPrepAction}
        >
          <span class="wsc-tile-head">
            {st.prepDone && view.activePrep.verb !== 'plate-cold' ? 'Done' : view.activePrep.actionLabel}
            {#if st.prepDone && view.activePrep.verb !== 'plate-cold'}<span class="wsc-tile-check">✓</span>{/if}
          </span>
          <span class="wsc-tile-sub">{view.activePrep.label}</span>
        </button>
        <button type="button" class="wsc-tile primary" data-testid="kitchen-to-stove-btn" onclick={toStove}>
          <span class="wsc-tile-head">{view.activeCook.id === 'cold-plate' ? 'Plate Cold Meal' : `Cook: ${view.activeCook.shortLabel}`}</span>
          <span class="wsc-tile-sub">Next step →</span>
        </button>
      </div>
      <div class="ko-row">
        {#each SEASONINGS as s (s.id)}
          {@const on = st.seasoningIds.includes(s.id)}
          <button type="button" class="ko-item" class:picked={on} onclick={() => doSeason(s.id)}>{s.label}</button>
        {/each}
      </div>
    {:else if st.stage === 'stove'}
      {#if view.sparkling}
        <div class="ko-reach" data-testid="sparkling-kitchen-badge">
          <span>Sparkling Kitchen active (+10% cooking quality &amp; joy!)</span>
        </div>
      {/if}
      {#if st.midCookDash?.active}
        <div class="ko-reach warn" data-testid="kitchen-dash-banner">
          <span>{st.midCookDash.caption} (pan is still heating!)</span>
          <button type="button" class="ko-eat" data-testid="kitchen-dash-return-btn" onclick={doResolveDash}>Back to Pan</button>
        </div>
      {/if}
      {#if st.fridgeLeftAjar}
        <div class="ko-reach warn">
          <span>Fridge door left ajar!</span>
          <button type="button" class="ko-eat" data-testid="kitchen-close-fridge-btn" onclick={doCloseAjarFridge}>Close Fridge Door</button>
        </div>
      {/if}
      {#if st.cookingStyle}
        <div class="ko-style-badge">
          <span>{st.cookingStyle === 'mise-en-place' ? 'Mise en Place' : st.cookingStyle === 'sloppy' ? 'Sloppy & Unfocused' : 'Everyday'}</span>
          {#if st.roleplayCaption}<small>{st.roleplayCaption}</small>{/if}
        </div>
      {/if}
      {#if view.activeCook.id !== 'cold-plate'}
        <div class="ko-row" role="group" aria-label="Burner heat dial">
          <span class="ko-muted">Dial:</span>
          {#each ['off', 'low', 'med', 'high'] as const as lvl (lvl)}
            {@const activeLvl = (st.burnerLevel ?? 'med') === lvl}
            <button
              type="button"
              class="ko-dial"
              class:picked={activeLvl}
              class:hot={lvl === 'high' && activeLvl}
              data-testid="kitchen-dial-{lvl}"
              onclick={() => setBurner(lvl)}
            >
              {lvl === 'off' ? 'Off' : lvl === 'low' ? 'Low' : lvl === 'med' ? 'Med' : 'High'}
            </button>
          {/each}
        </div>
        <div class="ko-meters">
          <div class="ko-meter" class:hot={st.heatPct > 98 || Boolean(st.panScorched)}>
            <span>Heat {Math.round(st.heatPct)}%{st.panScorched ? ' · SCORCHED' : ''}</span>
            <div><i style="width:{Math.min(100, st.heatPct)}%"></i></div>
          </div>
          <div class="ko-meter">
            <span>Doneness {Math.round(st.donenessPct)}%</span>
            <div><i class="done" style="width:{Math.min(100, st.donenessPct)}%"></i></div>
          </div>
        </div>
      {:else}
        <p class="ko-note" class:warn={view.hasRawRisk}>
          {view.hasRawRisk ? 'Warning: raw meat/fish/egg needs cooking!' : 'No-cook cold plate — fresh, safe, zero burn risk.'}
        </p>
      {/if}
      <div class="wsc-tiles">
        <button type="button" class="wsc-tile" data-testid="kitchen-stir-btn" onclick={() => doStove('stir')}>
          <span class="wsc-tile-head">{view.activeCook.actions[1]}</span>
          <span class="wsc-tile-sub">Keep cooking evenly</span>
        </button>
        {#if view.activeCook.id === 'oven'}
          <button type="button" class="wsc-tile" data-testid="kitchen-oven-door-btn" onclick={() => doStove('toggle-oven-door')}>
            <span class="wsc-tile-head">{st.ovenDoorOpen === false ? 'Open Door' : 'Close Door'}</span>
            <span class="wsc-tile-sub">Oven door</span>
          </button>
        {:else if view.activeCook.id !== 'cold-plate'}
          <button type="button" class="wsc-tile" data-testid="kitchen-flip-btn" onclick={() => doStove('flip')}>
            <span class="wsc-tile-head">{view.activeCook.actions[2]}</span>
            <span class="wsc-tile-sub">Cook both sides</span>
          </button>
        {/if}
        {#if view.activeCook.id !== 'cold-plate' && st.donenessPct < 82}
          <button type="button" class="wsc-tile" data-testid="kitchen-quick-finish-btn" onclick={doQuickFinish}>
            <span class="wsc-tile-head">Quick Finish</span>
            <span class="wsc-tile-sub">Golden &amp; ready</span>
          </button>
        {/if}
        <button type="button" class="wsc-tile primary" data-testid="kitchen-plate-btn" onclick={() => doPlate(false)}>
          <span class="wsc-tile-head">{st.donenessPct < 50 && view.hasRawRisk ? 'Plate Raw!' : 'Plate Meal'}</span>
          <span class="wsc-tile-sub">{Math.round(st.donenessPct)}% done</span>
        </button>
        {#if view.activeCook.id !== 'cold-plate'}
          <button type="button" class="wsc-tile" data-testid="kitchen-walk-away-btn" onclick={doWalkAway}>
            <span class="wsc-tile-head">Walk Away</span>
            <span class="wsc-tile-sub">Keep cooking</span>
          </button>
        {/if}
      </div>
      <div class="ko-row">
        <select
          class="ko-portions"
          value={String(st.portions ?? 1)}
          onchange={pickPortions}
          aria-label="Meal portions"
          data-testid="kitchen-portions-select"
        >
          <option value="1">Solo ×1</option>
          <option value="2">Share ×2</option>
          <option value="4">Feast ×4</option>
        </select>
      </div>
      {#if needsPlatePrompt}
        <div class="ko-row">
          <button type="button" class="primary" data-testid="kitchen-grab-plate-btn" onclick={doGrabCleanPlate}>Grab Clean Plate</button>
          <button type="button" data-testid="kitchen-eat-from-pan-btn" onclick={() => doPlate(true)}>Eat From Pan</button>
        </div>
      {/if}
      <div class="ko-row">
        <button type="button" class="ko-toggle" onclick={() => (showAllStations = !showAllStations)}>
          {showAllStations ? 'Hide vessels' : 'More methods…'}
        </button>
        {#if showAllStations}
          {#each view.cookMethods as cm (cm.id)}
            <button type="button" class="ko-item" class:picked={view.activeCook.id === cm.id} onclick={() => pickCookMethod(cm.id)}>
              {cm.shortLabel}
            </button>
          {/each}
        {/if}
      </div>
    {:else if st.stage === 'plate'}
      {@const meal = st.platedMeal}
      {#if meal}
        <p class="ko-meal" class:warn={meal.rawRisk || meal.qualityKind === 'burnt'}>
          <strong>{meal.title}</strong> · {meal.tierLabel} · +{meal.foodGain} food, {meal.funGain >= 0 ? '+' : ''}{meal.funGain} fun
          {#if meal.portions > 1}· {meal.servingsLeft}/{meal.portions} serving(s){/if}
          {#if meal.rawRisk}· raw illness risk!{/if}
        </p>
      {/if}
      <div class="ko-row">
        <button type="button" class="primary" data-testid="kitchen-carry-table-btn" onclick={toTable}>
          Carry to {view.labels.table} &amp; Sit
        </button>
        <button type="button" data-testid="kitchen-walk-plate-btn" onclick={doPickUpPlate}>Walk With Plate</button>
        {#if meal && meal.servingsLeft > 1}
          <button type="button" data-testid="kitchen-share-btn" onclick={doShare}>Share Meal (×{meal.servingsLeft})</button>
        {/if}
        <button type="button" data-testid="kitchen-to-sink-btn" onclick={toSink}>Wash at {view.labels.sink}</button>
      </div>
    {:else if st.stage === 'eat'}
      {@const meal = st.platedMeal}
      {#if meal}
        <p class="ko-meal" class:warn={meal.rawRisk || meal.qualityKind === 'burnt'}>
          <strong>{meal.title}</strong>
          {#if meal.sharedWith?.length}· Shared with {meal.sharedWith.join(', ')}{/if}
          {#if meal.illnessTriggered}· Stomach upset!{/if}
        </p>
      {/if}
      <div class="ko-row">
        <button type="button" class="primary" data-testid="kitchen-bite-btn" onclick={doBite}>Take Bite</button>
        {#if meal && meal.servingsLeft > 1}
          <button type="button" data-testid="kitchen-share-btn" onclick={doShare}>Share Extra (×{meal.servingsLeft - 1})</button>
        {/if}
        <button type="button" data-testid="kitchen-eat-btn" onclick={doEat}>Finish Eating</button>
        <button type="button" class:primary={Boolean(meal && meal.bitesLeft <= 1)} data-testid="kitchen-to-sink-btn" onclick={toSink}>
          {meal && meal.bitesLeft <= 1 ? 'Eat & Wash Plate' : `Wash at ${view.labels.sink}`}
        </button>
      </div>
    {:else if st.stage === 'sink'}
      {@const ss = st.sinkState}
      {@const q = view.dishware.dirtyQueue ?? []}
      <div class="ko-row" data-testid="kitchen-sink-counts">
        <span class="ko-pill">Sink: {q.length} dirty</span>
        <span class="ko-pill">Drying Rack: {view.dishware.dryingPlates} wet</span>
        <span class="ko-pill">Cupboard: {view.dishware.cleanPlates} clean</span>
      </div>
      {#if q.length > 0}
        <div class="ko-shelves" data-testid="kitchen-sink-grime-list">
          {#each q.slice(0, 6) as d (d.id)}
            <span class="ko-item" class:picked={d.grime === 'burnt'}>
              {d.label}
              <small>{d.grime === 'burnt' ? (d.soaked ? 'Soaked' : 'Burnt — Soak!') : d.grime === 'greasy' ? 'Greasy' : 'Dirty'}</small>
            </span>
          {/each}
        </div>
      {/if}
      {#if st.roleplayCaption}<p class="ko-muted">{st.roleplayCaption}</p>{/if}
      <div class="wsc-tiles">
        {#if ss?.step === 'stack'}
          <button type="button" class="wsc-tile primary" data-testid="sink-step-btn" onclick={() => doSinkStep('stack')}>
            <span class="wsc-tile-head">Stack by Sink</span>
            <span class="wsc-tile-sub">Step 1</span>
          </button>
        {:else if ss?.step === 'water-soap'}
          <button type="button" class="wsc-tile primary" data-testid="sink-step-btn" onclick={() => doSinkStep('water-soap')}>
            <span class="wsc-tile-head">{ss.eraBasin ? 'Fill Washbasin' : 'Warm Water & Soap'}</span>
            <span class="wsc-tile-sub">Fill sink</span>
          </button>
        {:else if ss?.step === 'soak'}
          <button type="button" class="wsc-tile primary" data-testid="sink-step-btn" onclick={() => doSinkStep('soak')}>
            <span class="wsc-tile-head">Soak Burnt Pan</span>
            <span class="wsc-tile-sub">Loosen grime</span>
          </button>
        {:else if ss?.step === 'scrub'}
          <button type="button" class="wsc-tile primary" data-testid="sink-step-btn" onclick={() => doSinkStep('scrub')}>
            <span class="wsc-tile-head">Scrub Dish</span>
            <span class="wsc-tile-sub">Wash clean</span>
          </button>
        {:else if ss?.step === 'rinse'}
          <button type="button" class="wsc-tile primary" data-testid="sink-step-btn" onclick={() => doSinkStep('rinse')}>
            <span class="wsc-tile-head">Rinse to Rack</span>
            <span class="wsc-tile-sub">Move to drying rack</span>
          </button>
        {:else if ss?.step === 'dry' || view.dishware.dryingPlates > 0}
          <button type="button" class="wsc-tile primary" data-testid="sink-dry-rack-btn" onclick={() => doSinkStep('put-away-dry')}>
            <span class="wsc-tile-head">Towel-Dry</span>
            <span class="wsc-tile-sub">Put away clean</span>
          </button>
        {:else}
          <button type="button" class="wsc-tile primary" data-testid="sink-done-btn" onclick={doWalkAway}>
            <span class="wsc-tile-head">Done</span>
            <span class="wsc-tile-sub">Spotless!</span>
          </button>
        {/if}
        <button
          type="button"
          class="wsc-tile"
          data-testid="kitchen-sink-wash-hands"
          onclick={() => {
            session.mutate((g) => {
              const res = performSinkCare(g, g.player.id, 'wash-hands');
              notice = res.message;
              noticeTone = 'ok';
            });
            atmosphereAudio.playFoley('splash');
          }}
        >
          <span class="wsc-tile-head">Wash Hands</span>
          <span class="wsc-tile-sub">2m</span>
        </button>
        {#if ss?.dishwasherAvailable && (q.length > 0 || view.dishware.dryingPlates > 0)}
          <button type="button" class="wsc-tile" data-testid="sink-dishwasher-btn" onclick={() => doSinkStep('dishwasher')}>
            <span class="wsc-tile-head">Dishwasher</span>
            <span class="wsc-tile-sub">2 min</span>
          </button>
        {/if}
        {#if q.length > 0 || view.dishware.dryingPlates > 0}
          <button type="button" class="wsc-tile" data-testid="sink-quick-wash-btn" onclick={() => doSinkStep('quick-wash')}>
            <span class="wsc-tile-head">Quick Wash All</span>
            <span class="wsc-tile-sub">Finish all dishes</span>
          </button>
        {/if}
      </div>
    {/if}
    {#if notice}<p class="ko-note" class:warn={noticeTone === 'warn'} role="status">{notice}</p>{/if}
  {/snippet}

  {#if isPlanner}
    <section class="ko-card ko-planner" aria-label="What would you like to cook?" data-testid="kitchen-planner-modal">
      <div class="ko-head">
        <strong>{stageTitle}</strong>
        <div class="ko-head-right">
          {@render stagePill()}
          <button
            type="button"
            class="ko-close-x"
            data-testid="kitchen-planner-close-btn"
            aria-label="Close cook planner"
            title="Close (Esc)"
            onclick={doWalkAway}
          >
            ×
          </button>
        </div>
      </div>
      {@render kitchenBody()}
    </section>
  {:else}
    <WorldStationCard
      title={stageTitle}
      bind:collapsed={dockCollapsed}
      testId="live-kitchen-overlay"
      ariaLabel="Live Kitchen"
      onClose={doWalkAway}
      headerMeta={stagePill}
    >
      {@render kitchenBody()}
    </WorldStationCard>
  {/if}
{/if}

<style>
  .ko-toggle {
    padding: 0.16rem 0.45rem;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.08);
    color: inherit;
    font-size: 0.68rem;
    cursor: pointer;
  }
  .ko-card {
    position: fixed;
    right: 0.9rem;
    top: 9rem;
    z-index: 25;
    pointer-events: auto;
    display: grid;
    gap: 0.42rem;
    width: min(94vw, 24.5rem);
    max-height: calc(100dvh - 14.5rem);
    overflow: auto;
    padding: 0.58rem 0.78rem;
    border-radius: 11px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: color-mix(in srgb, var(--sunken, #0f172a) 95%, transparent);
    color: var(--paper, #f1f5f9);
    font-size: 0.76rem;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
  }
  .ko-close-x {
    width: 28px;
    height: 28px;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    font-size: 0.95rem;
    line-height: 1;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
  }
  .ko-close-x:hover {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .ko-card.ko-planner {
    position: fixed;
    left: 50%;
    right: auto;
    top: calc(50% + 1.2rem);
    transform: translate(-50%, -50%);
    z-index: 34;
    pointer-events: auto;
    display: grid;
    gap: 0.48rem;
    width: min(94vw, 33rem);
    max-height: min(76dvh, 38rem);
    overflow: auto;
    padding: 0.72rem 0.88rem;
    border-radius: var(--r-lg);
    border: 1px solid var(--glass-border-accent);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    color: var(--paper);
    font-size: 0.76rem;
    box-shadow: var(--glass-shadow);
  }
  .ko-style-box {
    display: grid;
    gap: 0.2rem;
    padding: 0.38rem 0.5rem;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.12);
  }
  .ko-style-badge {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.25rem 0.6rem;
    font-size: 0.7rem;
    color: #fde68a;
  }
  .ko-style-badge small {
    color: var(--muted, #9aa4b2);
  }
  .ko-gather-list {
    display: grid;
    gap: 0.22rem;
  }
  .ko-gather-row {
    display: flex;
    justify-content: space-between;
    padding: 0.24rem 0.48rem;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.04);
    font-size: 0.72rem;
  }
  .ko-gather-row.active {
    border: 1px solid rgba(240, 196, 106, 0.65);
    color: #fde68a;
  }
  .ko-gather-row.done {
    color: #86efac;
  }
  .ko-planner-cta {
    padding-top: 0.25rem;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
  }
  @media (max-width: 640px) {
    .ko-card:not(.ko-planner) {
      left: 0.5rem;
      right: 0.5rem;
      top: auto;
      bottom: 6.2rem;
      width: auto;
      max-height: 52dvh;
    }
  }
  .ko-head,
  .ko-row,
  .ko-shelves {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .ko-head {
    justify-content: space-between;
  }
  .ko-head-right {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .ko-pill {
    font-size: 0.68rem;
    padding: 0.14rem 0.45rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    color: var(--muted, #9aa4b2);
  }
  .ko-pill.warn {
    color: #fca5a5;
    border-color: rgba(252, 165, 165, 0.55);
  }
  .ko-pill.gold {
    color: #fde68a;
    border-color: rgba(253, 230, 138, 0.55);
  }
  .ko-row select {
    flex: 1 1 180px;
    min-width: 0;
    padding: 0.22rem 0.45rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.08);
    color: inherit;
    font-size: 0.74rem;
  }
  .ko-row select.ko-portions {
    flex: 0 0 auto;
    width: auto;
  }
  .ko-chip-group {
    display: inline-flex;
    align-items: center;
    gap: 0.18rem;
  }
  .ko-item,
  .ko-eat,
  .ko-row button {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.22rem 0.5rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.07);
    color: inherit;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .ko-item small {
    color: var(--muted, #9aa4b2);
    font-size: 0.64rem;
  }
  .ko-item.needed {
    border-color: rgba(251, 191, 36, 0.75);
  }
  .ko-item.picked {
    border-color: #86efac;
    background: rgba(134, 239, 172, 0.16);
  }
  .ko-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: 0 0 auto;
  }
  .ko-row button.primary {
    border-color: transparent;
    background: var(--sodium, #f0c46a);
    color: var(--ink-on-accent, #111827);
    font-weight: 700;
  }
  .ko-row button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .ko-meters {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
  }
  .ko-meter span {
    display: block;
    font-size: 0.68rem;
    margin-bottom: 0.16rem;
    color: var(--muted, #9aa4b2);
  }
  .ko-meter.hot span {
    color: #fca5a5;
    font-weight: 700;
  }
  .ko-meter div {
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    overflow: hidden;
  }
  .ko-meter i {
    display: block;
    height: 100%;
    background: #fb923c;
  }
  .ko-meter.hot i {
    background: #ef4444;
  }
  .ko-meter i.done {
    background: #86efac;
  }
  .ko-meal,
  .ko-note,
  .ko-muted {
    margin: 0;
    font-size: 0.72rem;
  }
  .ko-meal.warn,
  .ko-note.warn {
    color: #fca5a5;
  }
  .ko-note {
    color: #86efac;
  }
  .ko-muted {
    color: var(--muted, #9aa4b2);
  }
  .ko-reach {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    padding: 0.22rem 0.46rem;
    border-radius: 7px;
    font-size: 0.68rem;
    background: rgba(56, 189, 248, 0.14);
    border: 1px solid rgba(56, 189, 248, 0.4);
    color: #e0f2fe;
  }
  .ko-reach.warn {
    background: rgba(245, 158, 11, 0.16);
    border-color: rgba(245, 158, 11, 0.55);
    color: #fde68a;
  }
  .ko-suggest-wrap {
    display: grid;
    gap: 0.24rem;
    padding: 0.34rem 0.45rem;
    border-radius: 8px;
    background: rgba(240, 196, 106, 0.08);
    border: 1px solid rgba(240, 196, 106, 0.35);
  }
  .ko-dial {
    padding: 0.18rem 0.48rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.06);
    color: inherit;
    font-size: 0.68rem;
    cursor: pointer;
  }
  .ko-dial.picked {
    background: #fbbf24;
    border-color: #fbbf24;
    color: #0f172a;
    font-weight: 700;
  }
  .ko-dial.hot.picked {
    background: #ef4444;
    border-color: #ef4444;
    color: #fff;
  }
  .ko-check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.7rem;
    color: var(--muted, #9aa4b2);
    cursor: pointer;
  }
  .ko-progress {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.24rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .ko-progress li {
    text-align: center;
    padding: 0.16rem 0.22rem;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.03);
    color: var(--muted, #9aa4b2);
    font-size: 0.65rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .ko-progress li.active {
    border-color: rgba(240, 196, 106, 0.8);
    background: rgba(240, 196, 106, 0.18);
    color: #fde68a;
  }
  .ko-progress li.done {
    border-color: rgba(134, 239, 172, 0.45);
    color: #86efac;
  }
  .ko-shelves-scroll {
    max-height: 11.5rem;
    overflow-y: auto;
    padding-right: 0.2rem;
  }
  .ko-picked-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.24rem 0.48rem;
    border-radius: 7px;
    border: 1px solid rgba(134, 239, 172, 0.35);
    background: rgba(134, 239, 172, 0.08);
    color: #bbf7d0;
    font-size: 0.7rem;
  }
</style>
