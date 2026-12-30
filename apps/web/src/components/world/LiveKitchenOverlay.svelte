<script lang="ts">
  import {
    dirtyDishesAt,
    eatKitchenItem,
    eatPlatedMeal,
    economyRealismOf,
    fridgeShelvesOf,
    kitchenEraLabelsOf,
    kitchenLiveOf,
    plateKitchenMeal,
    qualityTierOf,
    recipesOf,
    selectKitchenRecipeGuide,
    startKitchenPrep,
    startKitchenStove,
    startLiveInteraction,
    stepKitchenPrep,
    stepKitchenStove,
    toggleFridgePick,
    washKitchenDishes,
  } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';
  import { atmosphereAudio } from '../../lib/world/atmosphere-audio';

  const SEASONINGS: readonly { id: string; label: string }[] = [
    { id: 'salt', label: 'Salt' },
    { id: 'pepper', label: 'Pepper' },
    { id: 'herbs', label: 'Herbs' },
    { id: 'garlic', label: 'Garlic' },
  ];

  let notice = $state('');

  const view = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const state = kitchenLiveOf(g.world, g.player.id);
    if (!state) return null;
    const labels = kitchenEraLabelsOf(g.world);
    const shelves = fridgeShelvesOf(g, g.player.id);
    const recipes = recipesOf(g).slice(0, 14);
    const activeRecipe = state.recipeId ? recipes.find((r) => r.id === state.recipeId) : undefined;
    const neededIds = new Set(activeRecipe ? Object.keys(activeRecipe.ingredients) : []);
    const realism = economyRealismOf(g);
    const tier = qualityTierOf(state.qualityScore);
    const dirtyCount = dirtyDishesAt(g, state.placeId);
    return { state, labels, shelves, recipes, activeRecipe, neededIds, realism, tier, dirtyCount };
  });

  function pickRecipe(e: Event) {
    const id = (e.currentTarget as HTMLSelectElement).value || null;
    session.mutate((g) => {
      selectKitchenRecipeGuide(g, g.player.id, id, { autoPick: !!id });
    });
    atmosphereAudio.playFoley('clink');
    notice = id ? 'Recipe guide highlighted on shelves.' : '';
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
      notice = res.message;
    });
    atmosphereAudio.playFoley('complete');
  }

  function toPrep() {
    session.mutate((g) => {
      startKitchenPrep(g, g.player.id);
    });
    atmosphereAudio.playFoley('fridge-close');
  }

  function toStove() {
    session.mutate((g) => {
      startKitchenStove(g, g.player.id);
    });
    atmosphereAudio.playFoley('sizzle');
  }

  function doChop() {
    session.mutate((g) => {
      stepKitchenPrep(g, g.player.id, 'chop');
    });
    atmosphereAudio.playFoley('chop');
  }

  function doSeason(id: string) {
    session.mutate((g) => {
      stepKitchenPrep(g, g.player.id, 'season', id);
    });
    atmosphereAudio.playFoley('clink');
  }

  function doStove(act: 'heat' | 'stir' | 'flip') {
    session.mutate((g) => {
      stepKitchenStove(g, g.player.id, act);
    });
    atmosphereAudio.playFoley(act === 'heat' ? 'sizzle' : 'boil');
  }

  function doPlate() {
    session.mutate((g) => {
      const res = plateKitchenMeal(g, g.player.id);
      notice = res.notice;
    });
    atmosphereAudio.playFoley('clink');
  }

  function doEat() {
    session.mutate((g) => {
      const res = eatPlatedMeal(g, g.player.id);
      notice = res.notice;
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
  <section class="ko-card" aria-label="Live Kitchen" data-testid="live-kitchen-overlay">
    {#if st.stage === 'fridge'}
      <div class="ko-head">
        <strong>{view.labels.coldStorage}</strong>
        <span class="ko-pill">{st.pickedItems.length}/5 picked</span>
      </div>
      <div class="ko-row">
        <select value={st.recipeId ?? ''} onchange={pickRecipe} aria-label="Recipe guide" data-testid="kitchen-recipe-select">
          <option value="">Free-form improv (pick anything)</option>
          {#each view.recipes as r (r.id)}
            <option value={r.id}>Guide: {r.label}</option>
          {/each}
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
              {#if item.readyToEat}
                <button type="button" class="ko-eat" onclick={() => quickEat(item.itemId)}>Eat</button>
              {/if}
            </div>
          {/each}
        </div>
      {:else}
        <p class="ko-muted">Empty shelves — you can still head to the stove or buy groceries.</p>
      {/if}
      <div class="ko-row">
        <button type="button" class="primary" data-testid="kitchen-to-prep-btn" disabled={st.pickedItems.length === 0} onclick={toPrep}>
          Carry to {view.labels.prep}
        </button>
        <button type="button" data-testid="kitchen-to-stove-btn" onclick={toStove}>Straight to {view.labels.stove}</button>
      </div>
    {:else if st.stage === 'prep'}
      <div class="ko-head">
        <strong>{view.labels.prep}</strong>
        <span class="ko-pill">{st.chopsDone} chop(s) · {view.tier.label} ({st.qualityScore})</span>
      </div>
      <div class="ko-row">
        <button type="button" class="primary" data-testid="kitchen-chop-btn" onclick={doChop}>Chop</button>
        {#each SEASONINGS as s (s.id)}
          {@const on = st.seasoningIds.includes(s.id)}
          <button type="button" class="ko-item" class:picked={on} onclick={() => doSeason(s.id)}>{s.label}</button>
        {/each}
      </div>
      <div class="ko-row">
        <button type="button" class="primary" data-testid="kitchen-to-stove-btn" onclick={toStove}>Move to {view.labels.stove}</button>
      </div>
    {:else if st.stage === 'stove'}
      <div class="ko-head">
        <strong>{view.labels.stove}</strong>
        <span class="ko-pill">{view.realism.toUpperCase()} · {view.tier.label} ({st.qualityScore})</span>
      </div>
      <div class="ko-meters">
        <div class="ko-meter" class:hot={st.heatPct > 100}>
          <span>Heat {Math.round(st.heatPct)}%</span>
          <div><i style="width:{Math.min(100, st.heatPct)}%"></i></div>
        </div>
        <div class="ko-meter">
          <span>Doneness {Math.round(st.donenessPct)}%</span>
          <div><i class="done" style="width:{Math.min(100, st.donenessPct)}%"></i></div>
        </div>
      </div>
      <div class="ko-row">
        <button type="button" data-testid="kitchen-heat-btn" onclick={() => doStove('heat')}>Add Heat</button>
        <button type="button" data-testid="kitchen-stir-btn" onclick={() => doStove('stir')}>Stir Pan</button>
        <button type="button" data-testid="kitchen-flip-btn" onclick={() => doStove('flip')}>Flip</button>
        <button type="button" class="primary" data-testid="kitchen-plate-btn" disabled={st.donenessPct < 50} onclick={doPlate}> Plate Meal </button>
      </div>
    {:else if st.stage === 'plate'}
      <div class="ko-head">
        <strong>{view.labels.plate}</strong>
        <span class="ko-pill">{view.dirtyCount} dirty dish(es)</span>
      </div>
      {#if st.platedMeal}
        <p class="ko-meal">
          <strong>{st.platedMeal.title}</strong> · {st.platedMeal.tierLabel} ({st.platedMeal.score}) · +{st.platedMeal.foodGain} food
        </p>
      {/if}
      <div class="ko-row">
        <button type="button" class="primary" data-testid="kitchen-eat-btn" onclick={doEat}>Sit &amp; Eat</button>
        <button type="button" data-testid="kitchen-to-sink-btn" onclick={toSink}>Wash at {view.labels.sink}</button>
      </div>
    {/if}
    {#if notice}<p class="ko-note" role="status">{notice}</p>{/if}
  </section>
{/if}

<style>
  .ko-card {
    pointer-events: auto;
    display: grid;
    gap: 0.42rem;
    min-width: min(94vw, 24rem);
    max-width: min(96vw, 42rem);
    padding: 0.58rem 0.78rem;
    border-radius: 11px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: color-mix(in srgb, var(--sunken, #0f172a) 95%, transparent);
    color: var(--paper, #f1f5f9);
    font-size: 0.76rem;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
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
  .ko-pill {
    font-size: 0.68rem;
    padding: 0.14rem 0.45rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    color: var(--muted, #9aa4b2);
  }
  .ko-row select {
    flex: 1 1 200px;
    min-width: 0;
    padding: 0.22rem 0.45rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.08);
    color: inherit;
    font-size: 0.74rem;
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
  .ko-note {
    color: #86efac;
  }
  .ko-muted {
    color: var(--muted, #9aa4b2);
  }
</style>
