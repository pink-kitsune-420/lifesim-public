<script lang="ts">
  import {
    acquireStepStool,
    availableCookMethodsForWorld,
    carryPlateToTable,
    dirtyDishesAt,
    eatKitchenItem,
    eatPlatedMeal,
    economyRealismOf,
    fridgeShelvesOf,
    isRawIllnessRiskItem,
    kitchenEraLabelsOf,
    kitchenLiveOf,
    kitchenReachOf,
    liveInteractionOf,
    plateKitchenMeal,
    prepMethodsForWorld,
    qualityTierOf,
    recipesOf,
    selectKitchenRecipeGuide,
    setKitchenCookMethod,
    setKitchenPortions,
    setKitchenPrepMethod,
    sharePlatedMeal,
    startKitchenPrep,
    startKitchenStove,
    startLiveInteraction,
    stepKitchenPrep,
    stepKitchenStove,
    takePlatedBite,
    tickKitchenLiveHeat,
    toggleFridgePick,
    unpackGroceriesBag,
    washKitchenDishes,
    type CookMethod,
    type MealPortions,
    type PrepMethod,
  } from '@lifesim/bundled';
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
    if (!st || st.stage !== 'fridge') return;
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

  function doPlate() {
    session.mutate((g) => {
      const res = plateKitchenMeal(g, g.player.id);
      say(res.notice, res.summary?.rawRisk || res.summary?.qualityKind === 'burnt' ? 'warn' : 'ok');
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

  function toSink() {
    session.mutate((g) => {
      const placeId = view?.state.placeId ?? g.player.location;
      eatPlatedMeal(g, g.player.id);
      startLiveInteraction(g, {
        actorId: g.player.id,
        stationKind: 'kitchen-sink',
        stationId: `${placeId}:sink`,
        label: view?.labels.sink ?? 'Kitchen Sink',
        placeId,
        focusCamera: true,
      });
      if (dirtyDishesAt(g, placeId) > 0) {
        washKitchenDishes(g, g.player.id, placeId, { scrubbed: true });
      }
    });
    atmosphereAudio.playFoley('splash');
  }
</script>

{#if view}
  {@const st = view.state}
  <section class="ko-card" class:collapsed={dockCollapsed} aria-label="Live Kitchen" data-testid="live-kitchen-overlay">
    <div class="ko-head">
      <strong>
        {st.stage === 'prep'
          ? view.activePrep.label
          : st.stage === 'stove'
            ? view.activeCook.label
            : view.labels[st.stage === 'fridge' ? 'coldStorage' : st.stage === 'eat' ? 'table' : st.stage]}
      </strong>
      <div class="ko-head-right">
        {#if !dockCollapsed}
          {#if st.stage === 'fridge'}
            <span class="ko-pill">{st.pickedItems.length}/5 picked</span>
          {:else if st.stage === 'prep'}
            <span class="ko-pill">{st.chopsDone} prep · {st.seasoningIds.length} spice(s) · {st.qualityScore} pts</span>
          {:else if st.stage === 'stove'}
            <span
              class="ko-pill"
              class:warn={st.panScorched || (st.donenessPct < 50 && view.hasRawRisk) || st.heatPct > 105}
              class:gold={st.donenessPct >= 75 && st.seasoningIds.length >= 2 && st.qualityScore >= 85 && !st.panScorched}
            >
              {view.realism === 'cozy' ? 'COZY (Safe)' : view.realism.toUpperCase()} · {view.spiceHint}
            </span>
          {:else if st.stage === 'plate'}
            <span class="ko-pill">{view.dirtyCount} dirty dish(es)</span>
          {:else if st.stage === 'eat' && st.platedMeal}
            <span class="ko-pill">{st.platedMeal.bitesLeft}/3 bites · {st.platedMeal.tierLabel}</span>
          {/if}
        {/if}
        <button type="button" class="ko-toggle" onclick={() => (dockCollapsed = !dockCollapsed)}>
          {dockCollapsed ? 'Expand' : 'Hide'}
        </button>
      </div>
    </div>
    {#if !dockCollapsed}
      {#if view.reach.needsStepStool || view.reach.actorHeightM >= 2.05}
        <div class="ko-reach" class:warn={view.reach.blockedHighReach}>
          <span>{view.reach.note}</span>
          {#if view.reach.blockedHighReach}
            <button type="button" class="ko-eat" onclick={doGetStepStool}>Get Step-Stool</button>
          {/if}
        </div>
      {/if}
      {#if st.stage === 'fridge'}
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
        {#if view.shelves.length > 0}
          <div class="ko-shelves">
            {#each view.shelves as item (`${item.shelf}:${item.itemId}`)}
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
                  <small>{item.shelf}</small>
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
          <button type="button" class="primary" data-testid="kitchen-to-prep-btn" disabled={st.pickedItems.length === 0} onclick={toPrep}>
            Prep: {view.activePrep.label}
          </button>
          <button type="button" data-testid="kitchen-to-stove-btn" onclick={toStove}>
            {view.activeCook.id === 'cold-plate' ? 'Plate Cold Meal' : `Cook: ${view.activeCook.shortLabel}`}
          </button>
        </div>
      {:else if st.stage === 'prep'}
        <div class="ko-row" role="group" aria-label="Prep method">
          {#each view.prepMethods as pm (pm.id)}
            <button type="button" class="ko-item" class:picked={view.activePrep.id === pm.id} onclick={() => pickPrepMethod(pm.id)}>
              {pm.label}
            </button>
          {/each}
        </div>
        <div class="ko-row">
          <button type="button" class="primary" data-testid="kitchen-chop-btn" onclick={doPrepAction}>{view.activePrep.actionLabel}</button>
          {#each SEASONINGS as s (s.id)}
            {@const on = st.seasoningIds.includes(s.id)}
            <button type="button" class="ko-item" class:picked={on} onclick={() => doSeason(s.id)}>{s.label}</button>
          {/each}
        </div>
        <div class="ko-row">
          <button type="button" class="primary" data-testid="kitchen-to-stove-btn" onclick={toStove}>
            {view.activeCook.id === 'cold-plate' ? 'Plate Cold Meal' : `Cook: ${view.activeCook.shortLabel}`}
          </button>
        </div>
      {:else if st.stage === 'stove'}
        <div class="ko-row" role="group" aria-label="Cooking method">
          {#each view.cookMethods as cm (cm.id)}
            <button type="button" class="ko-item" class:picked={view.activeCook.id === cm.id} onclick={() => pickCookMethod(cm.id)}>
              {cm.shortLabel}
            </button>
          {/each}
        </div>
        {#if view.activeCook.id !== 'cold-plate'}
          <div class="ko-meters">
            <div class="ko-meter" class:hot={st.heatPct > 100 || Boolean(st.panScorched)}>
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
        <div class="ko-row">
          <button type="button" data-testid="kitchen-heat-btn" onclick={() => doStove('heat')}>{view.activeCook.actions[0]}</button>
          <button type="button" data-testid="kitchen-stir-btn" onclick={() => doStove('stir')}>{view.activeCook.actions[1]}</button>
          {#if view.activeCook.id === 'oven'}
            <button type="button" data-testid="kitchen-oven-door-btn" onclick={() => doStove('toggle-oven-door')}>
              {st.ovenDoorOpen === false ? 'Open Door' : 'Close Door'}
            </button>
          {:else}
            <button type="button" data-testid="kitchen-flip-btn" onclick={() => doStove('flip')}>{view.activeCook.actions[2]}</button>
          {/if}
          <select
            class="ko-portions"
            value={String(st.portions ?? 1)}
            onchange={pickPortions}
            aria-label="Meal portions"
            data-testid="kitchen-portions-select"
          >
            <option value="1">×1</option>
            <option value="2">×2</option>
            <option value="4">×4</option>
          </select>
          <button type="button" class="primary" data-testid="kitchen-plate-btn" onclick={doPlate}>
            {st.donenessPct < 50 && view.hasRawRisk ? 'Plate Raw!' : 'Plate Meal'}
          </button>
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
            Carry to {view.labels.table} &amp; Eat
          </button>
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
          <button type="button" data-testid="kitchen-to-sink-btn" onclick={toSink}>Wash at {view.labels.sink}</button>
        </div>
      {/if}
      {#if notice}<p class="ko-note" class:warn={noticeTone === 'warn'} role="status">{notice}</p>{/if}
    {/if}
  </section>
{/if}

<style>
  .ko-card.collapsed {
    width: auto;
    max-width: min(92vw, 18rem);
  }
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
  @media (max-width: 640px) {
    .ko-card {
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
</style>
