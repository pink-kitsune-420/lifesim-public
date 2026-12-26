<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    getActiveCurrency,
    money,
    type ActionOption,
    type EquipmentDef,
    type GarmentDef,
    type ShopDef,
    type ShoppingPresetDef,
  } from '@lifesim/engine';
  import {
    addToGroceryList,
    assetStore,
    checkoutShoppingCart,
    clearGroceryList,
    effectiveItemPrice,
    evaluateCartFit,
    groceryListOf,
    itemPhysical,
    knownRecipeIds,
    marketPriceFactor,
    marketPriceLabel,
    missingForRecipe,
    providerFor,
    recipesOf,
    removeFromGroceryList,
    resolveItemAsset,
    shopStockOf,
    shoppingPresetsForPlace,
    storeCatalogForPlace,
    suggestCartForGoal,
    supplyStatusLabel,
    type CartSuggestion,
  } from '@lifesim/bundled';
  import type { ActionView } from '../lib/shortcuts';
  import { session } from '../lib/session.svelte';
  import Pop from './Pop.svelte';

  let { view }: { view: ActionView } = $props();

  interface FurnitureMeta {
    id: string;
    slot: string;
    name: string;
    sleep?: number;
    tv?: number;
    decor?: number;
    mealBonus?: number;
    skillBonus?: Record<string, number>;
    storage?: { kind: 'closet' | 'pantry' | 'general'; capacity: number };
  }
  interface VehicleMeta {
    id: string;
    label: string;
    price: number;
    soldAt: string;
    parks: boolean;
    needsLicence?: boolean;
    description: string;
    speedKmh?: number;
    rainProtected?: boolean;
    costPerKm?: number;
    impressionBonus?: number;
    cargo?: { capacity: number; maxSize: 'medium' | 'large' | 'bulky' };
  }
  interface ShopCard {
    key: string;
    itemId: string;
    label: string;
    thumb: string;
    price?: number;
    group: string;
    description?: string;
    badges: string[];
    ownedCount: number;
    worn: boolean;
    placed: boolean;
    canCart: boolean;
    option?: ActionOption;
  }

  let selectedGroup = $state('All');
  let searchQuery = $state('');
  let mode = $state<'buy' | 'sell'>('buy');
  let busy = $state(false);
  let feedback = $state('');
  let assetTick = $state(0);

  // Multi-item Smart Cart & AI Shopping Assistant state (collapsed by default so catalog is immediately front-and-center)
  let cart = $state<Record<string, number>>({});
  let tender = $state<'money' | 'bank.cash'>('money');
  let smartOpen = $state(false);
  let recipePickId = $state('');
  let aiGoal = $state('');
  let aiBudget = $state('');
  let aiBusy = $state(false);
  let aiSuggestion = $state<CartSuggestion | null>(null);

  const offAssets = assetStore.onChange(() => assetTick++);
  onDestroy(() => offAssets());

  const data = $derived.by(() => {
    session.version;
    assetTick;
    const g = session.game!;
    const me = g.player;
    const place = g.place(me.location);
    const shopsReg = g.content.customRegistry<ShopDef>('shops');
    const shopMeta = shopsReg?.all().find((s) => place.tags.includes(s.tag));
    const garments = g.content.customRegistry<GarmentDef>('garments');
    const equipment = g.content.customRegistry<EquipmentDef>('equipment');
    const furniture = g.content.customRegistry<FurnitureMeta>('furniture');
    const vehicles = g.content.customRegistry<VehicleMeta>('vehicles');
    const wornMap = (me.flags.worn as Record<string, string> | undefined) ?? {};
    const wornSet = new Set(Object.values(wornMap));
    const homeFurn = new Set(((g.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[me.homeId ?? ''] ?? []);
    const ownedVehs = new Set(
      ((me.flags.vehicles as unknown as { kind: string; stolen?: boolean }[] | undefined) ?? []).filter((v) => !v.stolen).map((v) => v.kind),
    );
    const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

    const buyOpts = view.options.filter((o) => o.listed && o.category === 'Shop' && !o.target);
    const byItem = new Map<string, ActionOption>();
    for (const opt of buyOpts) {
      const rawId = opt.variant ?? opt.key;
      const itemId = rawId.startsWith('cash:') ? rawId.slice(5) : rawId;
      const prev = byItem.get(itemId);
      if (!prev || (!prev.enabled && opt.enabled)) byItem.set(itemId, opt);
    }

    const cards: ShopCard[] = [];
    const seenIds = new Set<string>();

    const isSupermarket = place.tags.includes('shop:groceries');
    for (const [itemId, opt] of byItem) {
      if (isSupermarket && itemId === 'groceries') continue;
      seenIds.add(itemId);
      const item = g.content.items.get(itemId);
      const gar = garments?.get(itemId);
      const eq = equipment?.get(itemId);
      const furn = furniture?.get(itemId);
      const veh = vehicles?.get(itemId);

      const badges: string[] = [];
      let group = 'General';
      if (gar) {
        group = cap(gar.slot);
        for (const [ctx, bonus] of Object.entries(gar.fits ?? {})) if (bonus > 0) badges.push(`+${Math.round(bonus * 100)}% ${ctx}`);
        for (const w of gar.weatherProtection ?? []) badges.push(`${cap(w)} shelter`);
        if (gar.pockets && gar.pockets.count > 0)
          badges.push(`${gar.pockets.count} ${gar.pockets.maxSize} pocket${gar.pockets.count === 1 ? '' : 's'}`);
      } else if (eq) {
        group = cap(eq.slot);
        if (eq.carry) badges.push(`Carries ${eq.carry.capacity} ${eq.carry.maxSize}`);
        for (const tag of eq.effects?.unlocksTags ?? []) {
          badges.push('Unlocks ' + tag.replace(/^(can|appliance):/, '').replace(/-/g, ' '));
        }
        for (const [sk, mult] of Object.entries(eq.effects?.skillMultipliers ?? {})) {
          const skLabel = g.content.stats.get(sk)?.label ?? sk;
          if (mult > 1) badges.push(`+${Math.round((mult - 1) * 100)}% ${skLabel}`);
        }
        for (const w of eq.effects?.weatherProtection ?? []) badges.push(`${cap(w)} shelter`);
        for (const [ctx, bonus] of Object.entries(eq.effects?.impressionBonus ?? {}))
          if (bonus > 0) badges.push(`+${Math.round(bonus * 100)}% ${ctx}`);
      } else if (furn) {
        group = cap(furn.slot === 'seat' ? 'Seating' : furn.slot);
        if (furn.sleep && furn.sleep > 1) badges.push(`+${Math.round((furn.sleep - 1) * 100)}% sleep`);
        if (furn.tv && furn.tv > 1) badges.push(`+${Math.round((furn.tv - 1) * 100)}% TV fun`);
        if (furn.mealBonus && furn.mealBonus > 1) badges.push(`+${Math.round((furn.mealBonus - 1) * 100)}% meals`);
        if (furn.decor) badges.push(`+${furn.decor} cosy`);
        if (furn.storage) badges.push(`+${furn.storage.capacity} ${furn.storage.kind}`);
        for (const [sk, mult] of Object.entries(furn.skillBonus ?? {})) {
          const skLabel = g.content.stats.get(sk)?.label ?? sk;
          if (mult > 1) badges.push(`+${Math.round((mult - 1) * 100)}% ${skLabel}`);
        }
      } else if (veh) {
        group = veh.needsLicence ? 'Motor' : 'Cycles & boards';
        if (veh.speedKmh) badges.push(`${veh.speedKmh} km/h`);
        if (veh.cargo) badges.push(`${veh.cargo.capacity} ${veh.cargo.maxSize} cargo`);
        if (veh.rainProtected) badges.push('Rain shelter');
        if (!veh.parks) badges.push('Carried');
        if (veh.needsLicence) badges.push('Needs licence');
        if (veh.impressionBonus && veh.impressionBonus > 0) badges.push(`+${Math.round(veh.impressionBonus * 100)}% style`);
      } else if (item) {
        if (item.tags.includes('outfit')) group = 'Full outfits';
        else if (item.tags.includes('food') || item.tags.includes('groceries')) group = 'Staples & Snacks';
        for (const [st, delta] of Object.entries(item.effects?.stats ?? {})) {
          const stLabel = g.content.stats.get(st)?.label ?? st;
          if (delta > 0) badges.push(`+${delta} ${stLabel}`);
        }
      }

      if (item && !item.tags.includes('served')) {
        const phys = itemPhysical(item);
        if (phys.size === 'bulky' || phys.size === 'large') badges.unshift(`${phys.label} (${phys.weightKg} kg)`);
        const qty = shopStockOf(g, place.id, item);
        if (qty !== null) badges.unshift(qty <= 0 ? 'Out of stock' : qty <= 3 ? `Low stock: ${qty}` : `In stock: ${qty}`);
      }

      const ownedCount = veh ? (ownedVehs.has(itemId) ? 1 : 0) : (me.inventory[itemId] ?? 0);
      const label = item?.label ?? veh?.label ?? opt.label.replace(/^Buy (a |an )?/i, '').replace(/\s*\([^)]+\)$/, '');
      cards.push({
        key: opt.key,
        itemId,
        label,
        thumb: resolveItemAsset({ id: itemId, label, category: group, slot: gar?.slot ?? eq?.slot ?? furn?.slot ?? veh?.soldAt, tags: item?.tags })
          .url,
        price: item ? effectiveItemPrice(g, place.id, item) : veh?.price,
        group,
        description: item?.description ?? veh?.description ?? opt.description,
        badges,
        ownedCount,
        worn: wornSet.has(itemId),
        placed: homeFurn.has(itemId),
        canCart: !veh && !!item && item.price !== undefined,
        option: opt,
      });
    }

    // Add specific supermarket aisle ingredients at grocery shops
    const marketEntries = storeCatalogForPlace(g, place.id, me.id);
    for (const entry of marketEntries) {
      if (seenIds.has(entry.item.id)) continue;
      seenIds.add(entry.item.id);
      cards.push({
        key: `market:${entry.item.id}`,
        itemId: entry.item.id,
        label: entry.item.label,
        thumb: resolveItemAsset({ id: entry.item.id, label: entry.item.label, category: entry.aisle, tags: entry.item.tags }).url,
        price: entry.price,
        group: entry.aisle,
        description: entry.item.description,
        badges: [`${entry.size} · ${entry.weightKg} kg`],
        ownedCount: entry.ownedTotal,
        worn: false,
        placed: false,
        canCart: true,
      });
    }

    const isGrocery = place.tags.includes('shop:groceries');
    // Put venue-signature aisles first (e.g., Produce/Bakery/Dairy before General board games at grocery shops!)
    const GROCERY_AISLE_ORDER = [
      'Produce',
      'Dairy & Eggs',
      'Bakery & Grains',
      'Meat & Seafood',
      'Pantry & Spices',
      'Drinks & Treats',
      'Staples & Snacks',
    ];
    if (isGrocery) {
      const rank = (grp: string) => {
        const i = GROCERY_AISLE_ORDER.indexOf(grp);
        return i >= 0 ? i : grp === 'General' ? 99 : 50;
      };
      cards.sort((a, b) => rank(a.group) - rank(b.group) || a.label.localeCompare(b.label));
    }

    const groups = ['All', ...new Set(cards.map((c) => c.group))];
    const sellOpts = view.options.filter((o) => !o.listed && o.category === 'Shop' && /^Sell /i.test(o.label));
    const checking = g.stat(me.id, 'money');
    const cashHand = g.content.stats.has('bank.cash') ? g.stat(me.id, 'bank.cash') : 0;
    const presets = shoppingPresetsForPlace(g, place.id);
    const known = isGrocery ? knownRecipeIds(g, me.id) : null;
    const recipes = isGrocery && known ? recipesOf(g).filter((r) => known.has(r.id)) : [];
    const fit = evaluateCartFit(g, me.id, place.id, cart);
    const hasAI = !!providerFor(g.content);
    const rawGroceryList = isGrocery ? groceryListOf(g, me.id) : {};
    const groceryListEntries = Object.entries(rawGroceryList)
      .filter(([, q]) => q > 0)
      .map(([id, qty]) => {
        const card = cards.find((c) => c.itemId === id && c.canCart);
        const it = g.content.items.get(id);
        return {
          id,
          label: card?.label ?? it?.label ?? id,
          qty,
          price: card?.price ?? it?.price ?? 0,
          available: !!card,
        };
      });
    const groceryListTotal = Math.round(groceryListEntries.reduce((s, e) => s + (e.available ? e.price * e.qty : 0), 0) * 100) / 100;

    const mktFactor = marketPriceFactor(g, place.id);
    const mktBadge = marketPriceLabel(mktFactor);
    const stockBadge = supplyStatusLabel(g.world, place.id);
    return {
      placeId: place.id,
      open: g.isOpen(place),
      title: shopMeta?.title ?? place.name,
      subtitle: `${place.name} · Checking ${money(checking)}${cashHand > 0 ? ` · Cash ${money(cashHand)}` : ''}${mktBadge ? ` · ${mktBadge}` : ''}${stockBadge ? ` · ${stockBadge}` : ''}`,
      mktBadge,
      cards,
      groups,
      sellOpts,
      checking,
      cashHand,
      presets,
      isGrocery,
      recipes,
      fit,
      hasAI,
      rawGroceryList,
      groceryListEntries,
      groceryListTotal,
    };
  });

  const shownCards = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.cards.filter((c) => {
      if (selectedGroup !== 'All' && c.group !== selectedGroup) return false;
      if (!q) return true;
      return (
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        (c.description?.toLowerCase().includes(q) ?? false) ||
        c.badges.some((b) => b.toLowerCase().includes(q))
      );
    });
  });

  const cartLines = $derived(
    Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([id, qty]) => {
        const it = session.game?.content.items.get(id);
        return { id, label: it?.label ?? id, qty, price: it?.price ?? 0 };
      }),
  );

  function addToCart(itemId: string, delta = 1) {
    const next = Math.max(0, (cart[itemId] ?? 0) + delta);
    if (next <= 0) {
      const copy = { ...cart };
      delete copy[itemId];
      cart = copy;
    } else {
      cart = { ...cart, [itemId]: next };
    }
  }

  function applyPreset(preset: ShoppingPresetDef) {
    const copy = { ...cart };
    for (const [id, qty] of Object.entries(preset.items)) {
      if (!data.cards.some((c) => c.itemId === id && c.canCart)) continue;
      copy[id] = (copy[id] ?? 0) + qty;
    }
    cart = copy;
    feedback = `Added “${preset.label}” items to your cart.`;
  }

  function addMissingForSelectedRecipe() {
    if (!recipePickId || !session.game) return;
    const rec = data.recipes.find((r) => r.id === recipePickId);
    if (!rec) return;
    const missing = missingForRecipe(session.game, session.game.player.id, rec);
    const entries = Object.entries(missing);
    if (!entries.length) {
      feedback = `You already have all ingredients for ${rec.label}!`;
      return;
    }
    const copy = { ...cart };
    for (const [id, qty] of entries) copy[id] = (copy[id] ?? 0) + qty;
    cart = copy;
    feedback = `Added ${entries.length} missing ingredient${entries.length === 1 ? '' : 's'} for ${rec.label} to your cart.`;
  }

  async function runAiAssistant(e: SubmitEvent) {
    e.preventDefault();
    if (!aiGoal.trim() || aiBusy || !session.game) return;
    aiBusy = true;
    feedback = '';
    try {
      const budget = aiBudget.trim() ? Number(aiBudget) : undefined;
      aiSuggestion = await suggestCartForGoal(session.game, data.placeId, aiGoal, Number.isFinite(budget) ? budget : undefined);
    } finally {
      aiBusy = false;
    }
  }

  function addGroceryListToCart() {
    const copy = { ...cart };
    let added = 0;
    for (const entry of data.groceryListEntries) {
      if (!entry.available) continue;
      copy[entry.id] = Math.max(copy[entry.id] ?? 0, entry.qty);
      added++;
    }
    cart = copy;
    feedback = added ? `Added ${added} Grocery List item${added === 1 ? '' : 's'} to your cart.` : 'No listed items are stocked here.';
  }

  function toggleOnGroceryList(itemId: string) {
    session.mutate((g) => {
      if (data.rawGroceryList[itemId]) removeFromGroceryList(g, g.player.id, itemId);
      else addToGroceryList(g, g.player.id, { [itemId]: 1 });
    });
  }

  function doClearGroceryList() {
    session.mutate((g) => clearGroceryList(g, g.player.id));
  }

  function addSuggestionToCart() {
    if (!aiSuggestion) return;
    const copy = { ...cart };
    for (const it of aiSuggestion.items) copy[it.id] = (copy[it.id] ?? 0) + it.qty;
    cart = copy;
    feedback = `Added ${aiSuggestion.items.length} suggested item${aiSuggestion.items.length === 1 ? '' : 's'} to your cart.`;
    aiSuggestion = null;
  }

  function doCartCheckout() {
    if (busy || data.fit.itemCount <= 0) return;
    const snapshot = $state.snapshot(cart);
    session.mutate((g) => {
      const res = checkoutShoppingCart(g, g.player.id, data.placeId, snapshot, tender);
      feedback = res.message;
      if (res.ok) cart = {};
    });
  }

  async function runSingleBuy(card: ShopCard) {
    if (busy) return;
    if (card.option) {
      if (!card.option.enabled) return;
      busy = true;
      feedback = '';
      try {
        const r = await session.perform(card.option.key);
        feedback = r.ok ? `Done: ${card.option.label}` : (r.reason ?? 'Could not complete purchase.');
      } finally {
        busy = false;
      }
      return;
    }
    session.mutate((g) => {
      const res = checkoutShoppingCart(g, g.player.id, data.placeId, { [card.itemId]: 1 }, tender);
      feedback = res.message;
    });
  }

  async function runSellOpt(opt: ActionOption) {
    if (busy || !opt.enabled) return;
    busy = true;
    feedback = '';
    try {
      const r = await session.perform(opt.key);
      feedback = r.ok ? `Done: ${opt.label}` : (r.reason ?? 'Could not sell.');
    } finally {
      busy = false;
    }
  }
</script>

<Pop title={data.title} sub={data.subtitle} wide>
  <div class="shop">
    <div class="shop-top-bar">
      {#if data.sellOpts.length}
        <div class="shop-modes" role="tablist" aria-label="Shop mode">
          <button type="button" role="tab" aria-selected={mode === 'buy'} onclick={() => (mode = 'buy')}>
            Browse stock ({data.cards.length})
          </button>
          <button type="button" role="tab" aria-selected={mode === 'sell'} onclick={() => (mode = 'sell')}>
            Sell / Trade-in ({data.sellOpts.length})
          </button>
        </div>
      {/if}
      {#if mode === 'buy'}
        <input type="search" class="search-box" aria-label="Search store items" bind:value={searchQuery} placeholder="Search items, aisles…" />
        <button type="button" class="pill" class:on={smartOpen} onclick={() => (smartOpen = !smartOpen)}>
          {smartOpen ? 'Hide Smart Presets' : 'Smart Presets & AI'}
        </button>
      {/if}
    </div>

    {#if feedback}<p class="feedback" role="status">{feedback}</p>{/if}

    {#if mode === 'buy'}
      {#if data.isGrocery && data.groceryListEntries.length > 0}
        <section class="list-box" aria-label="Your grocery list">
          <div class="cart-head">
            <div>
              <strong>Your Grocery List ({data.groceryListEntries.length})</strong>
              <small class="fit-note">Saved from your Kitchen &amp; Recipes — checking out crosses items off automatically.</small>
            </div>
            <div class="cart-controls">
              <button type="button" class="buy-btn" onclick={addGroceryListToCart}>
                Add List to Cart · {money(data.groceryListTotal)}
              </button>
              <button type="button" class="pill" onclick={doClearGroceryList}>Clear list</button>
            </div>
          </div>
          <ul class="cart-chips">
            {#each data.groceryListEntries as entry (entry.id)}
              <li>
                <span>{entry.qty > 1 ? `${entry.qty}× ` : ''}{entry.label}</span>
                <button
                  type="button"
                  aria-label={`Remove ${entry.label} from grocery list`}
                  onclick={() => session.mutate((g) => removeFromGroceryList(g, g.player.id, entry.id))}
                >
                  ×
                </button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if smartOpen}
        <section class="smart-box" aria-label="Smart shopping presets and assistant">
          {#if data.presets.length}
            <div class="preset-strip">
              <span class="mini-label">1-Click Bundles:</span>
              {#each data.presets as preset (preset.id)}
                <button type="button" class="pill" title={preset.description} onclick={() => applyPreset(preset)}>
                  + {preset.label}
                </button>
              {/each}
            </div>
          {/if}

          {#if data.isGrocery && data.recipes.length}
            <div class="recipe-helper">
              <select aria-label="Add missing ingredients for recipe" bind:value={recipePickId}>
                <option value="">Cook a recipe → add missing ingredients…</option>
                {#each data.recipes as rec (rec.id)}
                  <option value={rec.id}>{rec.label} ({rec.category})</option>
                {/each}
              </select>
              <button type="button" class="pill on" disabled={!recipePickId} onclick={addMissingForSelectedRecipe}> Add missing to cart </button>
            </div>
          {/if}

          <form class="ai-form" onsubmit={runAiAssistant}>
            <input
              type="text"
              aria-label="Shopping assistant goal"
              bind:value={aiGoal}
              placeholder={data.isGrocery
                ? `Ask Shopping Assistant (e.g. "3 high-protein dinners under ${money(22, { compact: true })}" or "breakfast basics")…`
                : 'Ask Shopping Assistant (e.g. "rainy commute kit" or "home storage upgrade")…'}
              maxlength="140"
            />
            <input
              type="number"
              class="budget-in"
              aria-label="Optional max budget"
              bind:value={aiBudget}
              placeholder={`Max ${getActiveCurrency().symbol}`}
              min="1"
              step="5"
            />
            <button type="submit" class="buy-btn" disabled={aiBusy || !aiGoal.trim()}>
              {aiBusy ? 'Planning…' : data.hasAI ? 'AI Suggest' : 'Suggest Cart'}
            </button>
          </form>

          {#if aiSuggestion}
            <div class="suggest-card">
              <p class="s-sum">{aiSuggestion.summary}</p>
              <ul class="s-list">
                {#each aiSuggestion.items as it (it.id)}
                  <li>
                    <strong>{it.qty}× {it.label}</strong> ({money(it.price * it.qty)}) — <small>{it.reason}</small>
                  </li>
                {/each}
              </ul>
              <div class="s-actions">
                <button type="button" class="buy-btn" onclick={addSuggestionToCart}>
                  Add suggested ({money(aiSuggestion.total)}) to Cart
                </button>
                <button type="button" class="pill" onclick={() => (aiSuggestion = null)}>Dismiss</button>
              </div>
            </div>
          {/if}
        </section>
      {/if}

      {#if cartLines.length}
        <section class="cart-box" aria-label="Shopping cart">
          <div class="cart-head">
            <div>
              <strong>Shopping Cart ({data.fit.itemCount} item{data.fit.itemCount === 1 ? '' : 's'})</strong>
              <small class="fit-note" class:warn={data.fit.willOverload || data.fit.bulkyDestination === 'blocked'}>
                {data.fit.fitNote}
              </small>
            </div>
            <div class="cart-controls">
              {#if data.cashHand > 0}
                <select aria-label="Payment method" bind:value={tender}>
                  <option value="money">Card ({money(data.checking)})</option>
                  <option value="bank.cash">Cash ({money(data.cashHand)})</option>
                </select>
              {/if}
              <button
                type="button"
                class="buy-btn"
                disabled={!data.open ||
                  data.fit.bulkyDestination === 'blocked' ||
                  (tender === 'money' ? data.checking : data.cashHand) < data.fit.total}
                onclick={doCartCheckout}
              >
                Checkout · {money(data.fit.total)}
              </button>
              <button type="button" class="pill" onclick={() => (cart = {})}>Clear</button>
            </div>
          </div>
          <ul class="cart-chips">
            {#each cartLines as line (line.id)}
              <li>
                <span>{line.label}</span>
                <button type="button" aria-label={`Remove one ${line.label}`} onclick={() => addToCart(line.id, -1)}>−</button>
                <strong>{line.qty}</strong>
                <button type="button" aria-label={`Add one ${line.label}`} onclick={() => addToCart(line.id, 1)}>+</button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if data.groups.length > 2}
        <div class="filters" role="group" aria-label="Filter stock">
          {#each data.groups as grp (grp)}
            <button
              type="button"
              class="pill"
              class:on={selectedGroup === grp}
              aria-pressed={selectedGroup === grp}
              onclick={() => (selectedGroup = grp)}
            >
              {grp}
            </button>
          {/each}
        </div>
      {/if}

      {#if shownCards.length}
        <div class="catalog-grid">
          {#each shownCards as card (card.key)}
            {@const inCart = cart[card.itemId] ?? 0}
            {@const enabled = card.option ? card.option.enabled : data.open && (card.price ?? 0) <= data.checking}
            <article class="item-card" class:disabled={!enabled}>
              <div class="card-top">
                <div class="card-title-row">
                  <img class="item-thumb" src={card.thumb} alt="" loading="lazy" />
                  <div>
                    <strong>{card.label}</strong>
                    <span class="group-tag">{card.group}</span>
                  </div>
                </div>
                {#if card.price !== undefined}
                  <span class="price">{money(card.price)}</span>
                {/if}
              </div>
              {#if card.description}<p class="desc">{card.description}</p>{/if}
              {#if card.badges.length || card.ownedCount > 0 || card.worn || card.placed}
                <div class="badges">
                  {#if card.worn}<span class="badge owned">Wearing</span>
                  {:else if card.placed}<span class="badge owned">At home</span>
                  {:else if card.ownedCount > 0}<span class="badge owned">Owned{card.ownedCount > 1 ? ` ×${card.ownedCount}` : ''}</span>{/if}
                  {#each card.badges as b (b)}<span class="badge">{b}</span>{/each}
                </div>
              {/if}
              <div class="card-foot">
                {#if card.option && !card.option.enabled && card.option.reason}
                  <small class="reason">{card.option.reason}</small>
                {/if}
                <div class="btn-pair">
                  {#if data.isGrocery && card.canCart}
                    {@const onList = !!data.rawGroceryList[card.itemId]}
                    <button
                      type="button"
                      class="list-toggle"
                      class:on={onList}
                      title="Save to your Grocery List"
                      onclick={() => toggleOnGroceryList(card.itemId)}
                    >
                      {onList ? '✓ Listed' : '+ List'}
                    </button>
                  {/if}
                  {#if card.canCart}
                    <button type="button" class="cart-add" onclick={() => addToCart(card.itemId, 1)}>
                      {inCart > 0 ? `+ Cart (${inCart})` : '+ Cart'}
                    </button>
                  {/if}
                  <button type="button" class="buy-btn" disabled={busy || !enabled} onclick={() => runSingleBuy(card)}>
                    {enabled ? (card.price !== undefined ? `Buy · ${money(card.price)}` : 'Buy') : 'Unavailable'}
                  </button>
                </div>
              </div>
            </article>
          {/each}
        </div>
      {:else}
        <p class="empty">Nothing matches that filter right now.</p>
      {/if}
    {:else}
      <div class="sell-list">
        {#each data.sellOpts as opt (opt.key)}
          <div class="sell-row">
            <div>
              <strong>{opt.label}</strong>
              {#if !opt.enabled && opt.reason}<small class="reason">{opt.reason}</small>{/if}
            </div>
            <button type="button" class="buy-btn" disabled={busy || !opt.enabled} onclick={() => runSellOpt(opt)}>Sell</button>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</Pop>

<style>
  .shop {
    display: grid;
    gap: 0.7rem;
  }
  .shop-top-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    align-items: center;
  }
  .search-box,
  .ai-form input,
  .recipe-helper select,
  .cart-controls select {
    min-height: 2.15rem;
    padding: 0.2rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    min-width: 0;
  }
  .search-box {
    flex: 1 1 11rem;
  }
  .shop-modes {
    display: flex;
    gap: 0.35rem;
  }
  .shop-modes button {
    padding: 0.3rem 0.7rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .shop-modes button[aria-selected='true'] {
    border-color: var(--sodium);
    color: var(--sodium);
    font-weight: 700;
  }
  .smart-box,
  .cart-box,
  .suggest-card {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.7rem 0.85rem;
    display: grid;
    gap: 0.5rem;
  }
  .cart-box {
    border-color: var(--sodium);
  }
  .preset-strip,
  .recipe-helper,
  .ai-form,
  .cart-head,
  .cart-controls,
  .s-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
  }
  .cart-head {
    justify-content: space-between;
  }
  .list-box {
    display: grid;
    gap: 0.5rem;
    padding: 0.7rem 0.8rem;
    border-radius: 12px;
    border: 1px solid color-mix(in srgb, var(--good, #4ade80) 55%, var(--line));
    background: color-mix(in srgb, var(--good, #4ade80) 8%, var(--raised));
  }
  .list-toggle {
    border: 1px dashed var(--line);
    background: var(--sunken);
    color: var(--ink-dim);
    border-radius: 8px;
    padding: 0.34rem 0.55rem;
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
  }
  .list-toggle.on,
  .list-toggle:hover {
    border-style: solid;
    border-color: color-mix(in srgb, var(--good, #4ade80) 65%, var(--line));
    color: var(--paper);
  }
  .mini-label {
    font-size: var(--t-xs);
    color: var(--muted);
    font-weight: 700;
  }
  .recipe-helper select,
  .ai-form > input:first-child {
    flex: 1 1 13rem;
  }
  .budget-in {
    width: 5.5rem;
  }
  .s-sum {
    margin: 0;
    font-size: var(--t-xs);
    font-weight: 700;
  }
  .s-list {
    margin: 0;
    padding-left: 1rem;
    font-size: var(--t-xs);
    display: grid;
    gap: 0.2rem;
  }
  .s-list small,
  .fit-note {
    color: var(--muted);
    font-size: var(--t-xs);
    display: block;
  }
  .fit-note.warn {
    color: var(--bad, #e07a6a);
  }
  .cart-chips {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .cart-chips li {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.16rem 0.45rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
  }
  .cart-chips button {
    width: 1.4rem;
    height: 1.4rem;
    border-radius: 50%;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    cursor: pointer;
    font-weight: 700;
  }
  .feedback {
    margin: 0;
    padding: 0.45rem 0.7rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--sodium);
    font-size: var(--t-xs);
  }
  .filters {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 0.3rem;
    padding-bottom: 0.1rem;
  }
  .filters::-webkit-scrollbar {
    display: none;
  }
  .filters .pill {
    flex: none;
    white-space: nowrap;
  }
  .pill,
  .cart-add {
    min-height: 2rem;
    padding: 0.2rem 0.65rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .pill.on {
    background: var(--sodium);
    color: #1c2029;
    border-color: var(--sodium);
    font-weight: 700;
  }
  .catalog-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 14.5rem), 1fr));
    gap: 0.55rem;
  }
  .item-card {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.65rem 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .item-card.disabled {
    opacity: 0.68;
  }
  .card-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
  }
  .card-title-row {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
  }
  .item-thumb {
    width: 2.7rem;
    height: 2.7rem;
    border-radius: var(--r-sm);
    object-fit: cover;
    flex-shrink: 0;
    border: 1px solid var(--line);
  }
  .card-top strong {
    display: block;
    font-size: var(--t-sm);
  }
  .group-tag {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .price {
    font-weight: 700;
    color: var(--sodium);
    font-size: var(--t-sm);
    white-space: nowrap;
  }
  .desc {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.35;
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .badge {
    font-size: 0.7rem;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
  }
  .badge.owned {
    border-color: var(--good);
    color: var(--good);
  }
  .card-foot {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .btn-pair {
    display: flex;
    gap: 0.35rem;
    align-items: center;
  }
  .cart-add {
    border-radius: var(--r-sm);
    min-height: 2.15rem;
    font-weight: 700;
  }
  .buy-btn {
    flex: 1;
    min-height: 2.15rem;
    padding: 0.25rem 0.7rem;
    border-radius: var(--r-sm);
    background: var(--sodium);
    color: #1c2029;
    border: 0;
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .buy-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .reason {
    color: var(--bad, #e07a6a);
    font-size: 0.72rem;
  }
  .sell-list {
    display: grid;
    gap: 0.45rem;
  }
  .sell-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.55rem 0.75rem;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
  }
  .empty {
    margin: 0;
    color: var(--muted);
    font-size: var(--t-sm);
  }
  @media (max-width: 640px) {
    .catalog-grid {
      grid-template-columns: 1fr;
    }
  }
  @media (max-height: 460px) {
    .catalog-grid {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
