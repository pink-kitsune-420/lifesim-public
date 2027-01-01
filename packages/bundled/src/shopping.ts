// Universal Smart Shopping Engine: multi-item cart, carry/trunk fit preview, aisle catalog,
// meal-plan & store presets, recipe missing-ingredient lists, and AI + offline Shopping Assistant.

import { money, type Game, type Id, type ItemDef, type RecipeDef, type ShoppingPresetDef } from '@lifesim/engine';
import { providerFor } from '@lifesim/mod-ai';
import {
  buildAiContinuityContext,
  BULKY_DELIVERY_FEE,
  MONEY,
  SINGLE_ITEM_COOK_SPECS,
  brainstormFridgeIdeas,
  buildFreestyleRecipe,
  carrySummary,
  checkRecipe,
  containerItemCount,
  homeContainerId,
  itemPhysical,
  kitchenStockOf,
  notifyShopTrade,
  ownedAppliances,
  parkedBulkyVehicle,
  pay,
  recipesOf,
  resolveAutoCookScore,
  shopStockBlock,
  syncEncumbrance,
  type FridgeIdea,
  ofThisAge,
} from '@lifesim/mod-core-life';

export const DEFAULT_SHOPPING_PRESETS: ShoppingPresetDef[] = [
  // Supermarket presets
  {
    id: 'preset.breakfast-basics',
    label: 'Breakfast Basics',
    shopTag: 'shop:groceries',
    category: 'Meal Plan',
    description: 'Eggs, butter, sourdough, spinach, milk, oats & honey for a week of mornings.',
    items: { 'ing.eggs': 1, 'ing.butter': 1, 'ing.sourdough': 1, 'ing.spinach': 1, 'ing.milk': 1, 'ing.oats': 1, 'ing.honey': 1 },
  },
  {
    id: 'preset.italian-pasta',
    label: 'Italian Pasta Night',
    shopTag: 'shop:groceries',
    category: 'Dinner',
    description: 'Spaghetti, mushrooms, vine tomatoes, garlic, basil, olive oil & parmesan.',
    items: { 'ing.pasta': 1, 'ing.mushrooms': 1, 'ing.tomatoes': 1, 'ing.garlic': 1, 'ing.basil': 1, 'ing.parmesan': 1, 'ing.olive-oil': 1 },
  },
  {
    id: 'preset.salmon-dinner',
    label: 'Garlic Butter Salmon',
    shopTag: 'shop:groceries',
    category: 'Dinner',
    description: 'Fresh salmon fillet, butter, lemons, garlic & baby spinach.',
    items: { 'ing.salmon': 1, 'ing.butter': 1, 'ing.lemons': 1, 'ing.garlic': 1, 'ing.spinach': 1 },
  },
  {
    id: 'preset.veggie-stirfry',
    label: 'Crispy Tofu Stir-Fry',
    shopTag: 'shop:groceries',
    category: 'Plant-Based',
    description: 'Firm tofu, jasmine rice, soy sauce, fresh ginger & baby spinach.',
    items: { 'ing.tofu': 1, 'ing.rice': 1, 'ing.soy-sauce': 1, 'ing.ginger': 1, 'ing.spinach': 1 },
  },
  {
    id: 'preset.bakers-box',
    label: "Weekend Baker's Box",
    shopTag: 'shop:groceries',
    category: 'Baking',
    description: 'Flour, butter, eggs, mixed berries, dark chocolate & wildflower honey.',
    items: { 'ing.flour': 1, 'ing.butter': 1, 'ing.eggs': 1, 'ing.berries': 1, 'ing.chocolate': 1, 'ing.honey': 1 },
  },
  {
    id: 'preset.weekly-essentials',
    label: 'Weekly Pantry Restock',
    shopTag: 'shop:groceries',
    category: 'Essentials',
    description: 'Balanced basket: chicken, eggs, rice, tomatoes, onions, garlic, sourdough & milk.',
    items: { 'ing.chicken': 1, 'ing.eggs': 1, 'ing.rice': 1, 'ing.tomatoes': 1, 'ing.onions': 1, 'ing.garlic': 1, 'ing.sourdough': 1, 'ing.milk': 1 },
  },
  // Clothes presets
  {
    id: 'preset.interview-ready',
    label: 'Job Interview Ready',
    shopTag: 'shop:clothes',
    category: 'Wardrobe',
    description: 'Crisp button-down, tailored chinos & leather Chelsea boots.',
    items: { 'crisp-shirt': 1, 'tailored-chinos': 1, 'chelsea-boots': 1 },
  },
  {
    id: 'preset.rainy-commute',
    label: 'Rainy Commute Kit',
    shopTag: 'shop:clothes',
    category: 'Wardrobe',
    description: 'Waterproof parka (3 medium pockets), cargo pants (4 small pockets) & Chelsea boots.',
    items: { 'waterproof-parka': 1, 'cargo-pants': 1, 'chelsea-boots': 1 },
  },
  // Gear presets
  {
    id: 'preset.home-chef',
    label: 'Home Chef Starter',
    shopTag: 'shop:gear',
    category: 'Kitchen',
    description: "Chef's Knife & Prep Board, Smart Slow Cooker & Canvas Daypack.",
    items: { 'chef-knife-set': 1, 'slow-cooker': 1, 'canvas-daypack': 1 },
  },
  {
    id: 'preset.freelance-kit',
    label: 'Remote Freelancer Kit',
    shopTag: 'shop:gear',
    category: 'Work',
    description: 'Refurbished laptop, waxed messenger bag & windproof umbrella.',
    items: { laptop: 1, 'messenger-bag': 1, umbrella: 1 },
  },
  // Furniture presets
  {
    id: 'preset.storage-pack',
    label: 'Home Storage Bundle',
    shopTag: 'shop:furniture',
    category: 'Storage',
    description: 'Oak Wardrobe (+18 closet), Kitchen Pantry Rack (+14 pantry) & Tall Bookshelf (+12 stash).',
    items: { 'oak-wardrobe': 1, 'pantry-rack': 1, bookshelf: 1 },
  },
  {
    id: 'preset.pro-kitchen',
    label: 'Pro Kitchen Appliances',
    shopTag: 'shop:furniture',
    category: 'Kitchen',
    description: 'Cast-iron cookware set & Countertop Dishwasher (2-min cleanup!).',
    items: { 'cookware-set': 1, dishwasher: 1 },
  },
];

export interface StoreCatalogItem {
  item: ItemDef;
  aisle: string;
  price: number;
  size: string;
  weightKg: number;
  ownedTotal: number;
  isBulky: boolean;
}

/** All shopping presets matching a place's `shop:*` tags (combining defaults + Pack v2 custom presets). */
export function shoppingPresetsForPlace(game: Game, placeId: Id): ShoppingPresetDef[] {
  const place = game.world.places[placeId];
  if (!place) return [];
  const custom = (game.content.customRegistry<ShoppingPresetDef>('shopping-presets')?.all() ?? []) as ShoppingPresetDef[];
  const all = [...DEFAULT_SHOPPING_PRESETS, ...custom];
  // What isn't made yet is left off the list, and a list with nothing on it is left out.
  const sold = (id: Id) => {
    const item = game.content.items.get(id);
    return !!item && ofThisAge(game, item);
  };
  return all
    .filter((p) => place.tags.includes(p.shopTag))
    .map((p) => ({ ...p, items: Object.fromEntries(Object.entries(p.items).filter(([id]) => sold(id))) }))
    .filter((p) => Object.keys(p.items).length);
}

/** All items sold at `placeId`, including the full 32-item supermarket aisle catalog when `shop:groceries` is present. */
export function storeCatalogForPlace(game: Game, placeId: Id, who = game.player.id): StoreCatalogItem[] {
  const place = game.world.places[placeId];
  if (!place) return [];
  const soldTags = new Set(place.tags.filter((t) => t.startsWith('shop:')).map((t) => `sold:${t.slice(5)}`));
  if (place.tags.includes('shop:groceries')) soldTags.add('sold:market');

  const stock = kitchenStockOf(game, who);
  const me = game.char(who);
  const homeStash = me.homeId ? homeContainerId(me.homeId, 'general') : undefined;
  const homeCloset = me.homeId ? homeContainerId(me.homeId, 'closet') : undefined;

  const isSupermarket = place.tags.includes('shop:groceries');
  return game.content.items
    .all()
    .filter(
      (it) =>
        it.price !== undefined &&
        ofThisAge(game, it) &&
        !it.tags.includes('served') &&
        !(isSupermarket && it.id === 'groceries') &&
        it.tags.some((t) => soldTags.has(t)),
    )
    .map((it) => {
      const aisleTag = it.tags.find((t) => t.startsWith('aisle:'));
      const slotTag = it.tags.find((t) => t.startsWith('slot:'));
      const aisle = aisleTag
        ? aisleTag.slice('aisle:'.length)
        : it.tags.includes('garment')
          ? slotTag
            ? slotTag.slice(5).replace(/^./, (c) => c.toUpperCase())
            : 'Clothes'
          : it.tags.includes('equipment')
            ? 'Gear & Appliances'
            : it.tags.includes('furniture')
              ? 'Furniture'
              : it.tags.includes('food') || it.tags.includes('groceries')
                ? 'Staples & Snacks'
                : 'General';
      const phys = itemPhysical(it);
      const ownedTotal =
        (stock[it.id] ?? 0) +
        (homeStash ? containerItemCount(game, homeStash, it.id) : 0) +
        (homeCloset ? containerItemCount(game, homeCloset, it.id) : 0);
      return {
        item: it,
        aisle,
        price: it.price!,
        size: phys.label,
        weightKg: phys.weightKg,
        ownedTotal,
        isBulky: phys.size === 'bulky',
      };
    })
    .sort((a, b) => a.aisle.localeCompare(b.aisle) || a.item.label.localeCompare(b.item.label));
}

/** Exact minimal ingredients missing from Pockets + Home Pantry to cook `recipe`. */
export function missingForRecipe(game: Game, who: Id, recipe: RecipeDef): Record<string, number> {
  const check = checkRecipe(game, who, recipe);
  const out: Record<string, number> = {};
  for (const m of check.missingIngredients) out[m.id] = m.need - m.have;
  return out;
}

export interface CartFitEvaluation {
  subtotal: number;
  deliveryFee: number;
  total: number;
  itemCount: number;
  addedSlots: number;
  addedWeightKg: number;
  bulkyCount: number;
  bulkyDestination: 'none' | 'trunk' | 'delivery' | 'blocked';
  trunkLabel?: string;
  willOverload: boolean;
  fitNote: string;
}

/** Preview cost, bulky delivery/trunk routing, and live on-person pocket/bag fit before checkout. */
export function evaluateCartFit(game: Game, who: Id, placeId: Id, cart: Record<string, number>): CartFitEvaluation {
  let subtotal = 0;
  let itemCount = 0;
  let addedSlots = 0;
  let addedWeightKg = 0;
  let bulkyCount = 0;

  for (const [id, rawQty] of Object.entries(cart)) {
    const qty = Math.max(0, Math.floor(rawQty));
    if (!qty) continue;
    const it = game.content.items.get(id);
    if (!it || it.price === undefined) continue;
    const phys = itemPhysical(it);
    subtotal += it.price * qty;
    itemCount += qty;
    if (phys.size === 'bulky') {
      bulkyCount += qty;
    } else {
      addedSlots += phys.slots * qty;
      addedWeightKg += phys.weightKg * qty;
    }
  }

  subtotal = Math.round(subtotal * 100) / 100;
  const me = game.char(who);
  const bulkyCar = bulkyCount > 0 ? parkedBulkyVehicle(game, who, placeId) : undefined;
  const homePlace = me.homeId ? game.world.places[me.homeId] : undefined;
  const canDeliver = !!homePlace && !homePlace.tags.includes('dorm');
  const sandbox = !!me.flags.sandbox;

  let bulkyDestination: CartFitEvaluation['bulkyDestination'] = 'none';
  let deliveryFee = 0;
  if (bulkyCount > 0) {
    if (bulkyCar) {
      bulkyDestination = 'trunk';
    } else if (canDeliver) {
      bulkyDestination = 'delivery';
      deliveryFee = sandbox ? 0 : BULKY_DELIVERY_FEE;
    } else {
      bulkyDestination = 'blocked';
    }
  }

  const carry = carrySummary(game, who);
  const projectedSlots = carry.totalSlots + addedSlots;
  const projectedKg = carry.totalWeightKg + addedWeightKg;
  const willOverload = projectedSlots > carry.totalCapacity + carry.handsCapacity || projectedKg > 15;

  let fitNote = 'Fits comfortably in your pockets/bag.';
  if (bulkyDestination === 'blocked') fitNote = 'Bulky items require a parked car trunk or a home address for delivery.';
  else if (bulkyDestination === 'trunk') fitNote = `Bulky items load into your ${bulkyCar!.label} trunk (free).`;
  else if (bulkyDestination === 'delivery')
    fitNote = `Bulky items deliver straight to your flat (${deliveryFee ? `+${money(deliveryFee)}` : 'Free'}).`;
  else if (willOverload)
    fitNote = `Heavy haul (+${addedWeightKg.toFixed(1)} kg) — will overload your pockets until stashed in a bag, car trunk, or home pantry.`;

  return {
    subtotal,
    deliveryFee,
    total: Math.round((subtotal + deliveryFee) * 100) / 100,
    itemCount,
    addedSlots: Math.round(addedSlots * 10) / 10,
    addedWeightKg: Math.round(addedWeightKg * 10) / 10,
    bulkyCount,
    bulkyDestination,
    trunkLabel: bulkyCar?.label,
    willOverload,
    fitNote,
  };
}

/** Check out a multi-item shopping cart cleanly in one event-sourced transaction. */
export function checkoutShoppingCart(
  game: Game,
  who: Id,
  placeId: Id,
  cart: Record<string, number>,
  account: typeof MONEY | 'bank.cash' = MONEY,
): { ok: boolean; message: string; boughtCount: number; total: number } {
  const place = game.world.places[placeId];
  if (!place) return { ok: false, message: 'Shop not found.', boughtCount: 0, total: 0 };
  if (!game.isOpen(place)) return { ok: false, message: `${place.name} is closed right now.`, boughtCount: 0, total: 0 };

  const fit = evaluateCartFit(game, who, placeId, cart);
  if (fit.itemCount <= 0) return { ok: false, message: 'Your cart is empty.', boughtCount: 0, total: 0 };
  if (fit.bulkyDestination === 'blocked') return { ok: false, message: fit.fitNote, boughtCount: 0, total: 0 };

  const bal = game.stat(who, account);
  if (bal < fit.total) {
    return {
      ok: false,
      message: `Not enough ${account === MONEY ? 'in Checking' : 'cash in hand'} (need ${money(fit.total)}, have ${money(bal)}).`,
      boughtCount: 0,
      total: fit.total,
    };
  }

  for (const [id, rawQty] of Object.entries(cart)) {
    const qty = Math.max(0, Math.floor(rawQty));
    if (!qty) continue;
    const it = game.content.items.get(id);
    if (!it || it.price === undefined) continue;
    const block = shopStockBlock(game, placeId, it);
    if (block) return { ok: false, message: `${it.label}: ${block}`, boughtCount: 0, total: fit.total };
  }

  const me = game.char(who);
  const bulkyCar = fit.bulkyCount > 0 ? parkedBulkyVehicle(game, who, placeId) : undefined;
  const homeStash = me.homeId ? homeContainerId(me.homeId, 'general') : undefined;
  const names: string[] = [];

  for (const [id, rawQty] of Object.entries(cart)) {
    const qty = Math.max(0, Math.floor(rawQty));
    if (!qty) continue;
    const it = game.content.items.get(id);
    if (!it || it.price === undefined) continue;
    names.push(qty > 1 ? `${qty}× ${it.label}` : it.label);
    const isBulky = itemPhysical(it).size === 'bulky';
    if (isBulky && bulkyCar) {
      game.emit('storage.adjust', { container: bulkyCar.containerId, item: id, delta: qty });
    } else if (isBulky && homeStash) {
      game.emit('storage.adjust', { container: homeStash, item: id, delta: qty });
    } else {
      game.give(who, id, qty);
    }
    notifyShopTrade(game, placeId, id, -qty);
  }

  pay(game, who, -fit.total, {
    with: place.name,
    category: place.tags.includes('shop:groceries') ? 'food' : 'shopping',
    note: names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3} more` : ''),
  });
  game.advance(5);
  syncEncumbrance(game, who);

  // Automatically cross purchased items off the player's Grocery List!
  const boughtIds = Object.entries(cart)
    .filter(([, q]) => Math.floor(q) > 0)
    .map(([id]) => id);
  if (boughtIds.length > 0 && game.world.flags.groceryList) {
    game.emit('kitchen.grocery-list', { who, remove: boughtIds });
  }

  const summary = `Checked out ${fit.itemCount} item${fit.itemCount === 1 ? '' : 's'} at ${place.name} for ${money(fit.total)}.`;
  game.narrate(summary, 'info');
  return { ok: true, message: summary, boughtCount: fit.itemCount, total: fit.total };
}

export interface CartSuggestion {
  source: 'ai' | 'offline';
  summary: string;
  items: { id: Id; label: string; qty: number; price: number; reason: string }[];
  total: number;
}

function parseBudgetHint(goal: string, explicitBudget?: number): number | undefined {
  if (explicitBudget !== undefined && explicitBudget > 0) return explicitBudget;
  const m = /(?:under|below|max|budget|<=?)\s*[€$£¥₡]?\s*(\d+(?:\.\d{1,2})?)/i.exec(goal);
  return m ? Number(m[1]) : undefined;
}

function buildOfflineCartSuggestion(game: Game, placeId: Id, goal: string, budget?: number): CartSuggestion {
  const catalog = storeCatalogForPlace(game, placeId);
  const byId = new Map(catalog.map((c) => [c.item.id, c]));
  const low = goal.toLowerCase();
  const limit = budget ?? Math.max(25, Math.min(180, game.stat(game.player.id, MONEY)));

  const picks: { id: Id; qty: number; reason: string }[] = [];
  const add = (id: Id, qty: number, reason: string) => {
    if (!byId.has(id)) return;
    const prev = picks.find((p) => p.id === id);
    if (prev) prev.qty += qty;
    else picks.push({ id, qty, reason });
  };

  // Match presets or recipes first
  const presets = shoppingPresetsForPlace(game, placeId);
  const matchedPreset = presets.find(
    (p) =>
      low.includes(p.label.toLowerCase()) ||
      (/breakfast|morning|egg|pancake|oat/.test(low) && p.id.includes('breakfast')) ||
      (/pasta|italian|spaghetti/.test(low) && p.id.includes('pasta')) ||
      (/salmon|fish|seafood/.test(low) && p.id.includes('salmon')) ||
      (/vegan|vegetarian|plant|tofu|stir/.test(low) && p.id.includes('stirfry')) ||
      (/bak|cake|tart|sweet|dessert|chocolate/.test(low) && p.id.includes('bakers')) ||
      (/interview|work|smart|formal/.test(low) && p.id.includes('interview')) ||
      (/rain|wet|weather|coat|pocket/.test(low) && p.id.includes('rainy')) ||
      (/chef|cook|kitchen/.test(low) && (p.id.includes('chef') || p.id.includes('kitchen'))) ||
      (/storage|closet|wardrobe|pantry|shelf/.test(low) && p.id.includes('storage')),
  );

  if (matchedPreset) {
    for (const [id, qty] of Object.entries(matchedPreset.items)) {
      add(id, qty, `Part of ${matchedPreset.label}`);
    }
  } else if (/protein|gym|muscle|fit/.test(low)) {
    add('ing.chicken', 1, 'Lean high-protein base');
    add('ing.eggs', 1, 'Versatile breakfast & bowl protein');
    add('ing.tofu', 1, 'Affordable plant protein');
    add('ing.rice', 1, 'Clean carb pairing');
    add('ing.spinach', 1, 'Fresh greens');
  } else if (/cheap|budget|broke|save|simple/.test(low)) {
    for (const c of catalog
      .slice()
      .sort((a, b) => a.price - b.price)
      .slice(0, 6)) {
      add(c.item.id, 1, 'Best value staple');
    }
  } else if (/bag|carry|pocket|backpack/.test(low)) {
    add('canvas-daypack', 1, '7 medium everyday carry slots');
    add('canvas-tote', 1, 'Light market tote');
    add('cargo-pants', 1, '4 small everyday pockets');
  } else {
    // Try matching recipes by keyword, else pick versatile unowned staples
    const matchingRecipes = recipesOf(game).filter((r) =>
      low.split(/\s+/).some((w) => w.length >= 4 && `${r.label} ${r.category} ${r.description}`.toLowerCase().includes(w)),
    );
    if (matchingRecipes.length) {
      for (const r of matchingRecipes.slice(0, 2)) {
        const miss = missingForRecipe(game, game.player.id, r);
        for (const [id, qty] of Object.entries(miss)) add(id, qty, `For ${r.label}`);
      }
    }
    if (!picks.length) {
      for (const c of catalog.filter((x) => x.ownedTotal === 0).slice(0, 5)) {
        add(c.item.id, 1, `Popular in ${c.aisle}`);
      }
    }
  }

  // Enforce budget cap cleanly
  const items: CartSuggestion['items'] = [];
  let total = 0;
  for (const p of picks) {
    const entry = byId.get(p.id);
    if (!entry) continue;
    const cost = entry.price * p.qty;
    if (total + cost > limit + 0.001 && items.length > 0) continue;
    total = Math.round((total + cost) * 100) / 100;
    items.push({ id: p.id, label: entry.item.label, qty: p.qty, price: entry.price, reason: p.reason });
  }

  return {
    source: 'offline',
    summary: items.length
      ? `Suggested ${items.length} item${items.length === 1 ? '' : 's'} (${money(total)}) matched to “${goal.trim() || 'everyday essentials'}”.`
      : 'No matching items fit inside that budget at this store.',
    items,
    total,
  };
}

/** AI-assisted (with rich offline fallback) shopping cart planner grounded strictly in store stock & budget. */
export async function suggestCartForGoal(game: Game, placeId: Id, goal: string, explicitBudget?: number): Promise<CartSuggestion> {
  const budget = parseBudgetHint(goal, explicitBudget);
  const fallback = buildOfflineCartSuggestion(game, placeId, goal, budget);
  const provider = providerFor(game.content);
  if (!provider || !goal.trim()) return fallback;

  const catalog = storeCatalogForPlace(game, placeId);
  if (!catalog.length) return fallback;
  const byId = new Map(catalog.map((c) => [c.item.id, c]));
  const limit = budget ?? Math.max(25, Math.min(250, game.stat(game.player.id, MONEY)));
  const stockList = catalog
    .slice(0, 45)
    .map((c) => `${c.item.id} (${c.item.label}, ${money(c.price)}, ${c.aisle}${c.ownedTotal ? `, owned:${c.ownedTotal}` : ''})`)
    .join('; ');

  let res: Awaited<ReturnType<typeof provider.complete>> | null = null;
  try {
    res = await Promise.race([
      provider.complete({
        context: buildAiContinuityContext(game, { purpose: 'shopping' }).text,
        schemaName: 'shopping_cart_suggestion',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['summary', 'items'],
          properties: {
            summary: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'qty', 'reason'],
                properties: {
                  id: { type: 'string' },
                  qty: { type: 'integer' },
                  reason: { type: 'string' },
                },
              },
            },
          },
        },
        maxTokens: 320,
        temperature: 0.4,
        messages: [
          {
            role: 'system',
            content:
              'You are a practical shopping assistant inside a life sim. Recommend ONLY item IDs from the provided store stock, staying strictly under the budget. Return concise JSON.',
          },
          {
            role: 'user',
            content: `Goal: "${goal.trim()}"\nMax budget: ${money(limit)}\nStore stock: ${stockList}`,
          },
        ],
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
    ]);
  } catch {
    return fallback;
  }

  if (!res || !res.ok || !res.json || typeof res.json !== 'object') return fallback;
  const raw = res.json as { summary?: string; items?: { id?: string; qty?: number; reason?: string }[] };
  const items: CartSuggestion['items'] = [];
  let total = 0;
  for (const row of raw.items ?? []) {
    if (!row?.id || !byId.has(row.id)) continue;
    const entry = byId.get(row.id)!;
    const qty = Math.max(1, Math.min(5, Math.round(Number(row.qty) || 1)));
    if (total + entry.price * qty > limit + 0.001 && items.length > 0) continue;
    total = Math.round((total + entry.price * qty) * 100) / 100;
    items.push({
      id: entry.item.id,
      label: entry.item.label,
      qty,
      price: entry.price,
      reason: typeof row.reason === 'string' && row.reason.trim() ? row.reason.trim().slice(0, 72) : entry.aisle,
    });
  }

  if (!items.length) return fallback;
  return {
    source: 'ai',
    summary: typeof raw.summary === 'string' && raw.summary.trim() ? raw.summary.trim().slice(0, 140) : fallback.summary,
    items,
    total,
  };
}

/**
 * Optional AI Chef inspiration strictly grounded in what the character actually has in their fridge/pantry.
 * Falls back gracefully to deterministic skill-based `brainstormFridgeIdeas` within 4.5s.
 */
export async function askChefFridgeIdeas(game: Game, who: Id, craving = ''): Promise<FridgeIdea | null> {
  const fallbacks = brainstormFridgeIdeas(game, who, 3);
  const stock = kitchenStockOf(game, who);
  const availableIds = Object.entries(stock)
    .filter(([id, q]) => {
      if (q <= 0) return false;
      const it = game.content.items.get(id);
      return !!it && (it.tags.includes('ingredient') || id in SINGLE_ITEM_COOK_SPECS);
    })
    .map(([id]) => id);

  if (availableIds.length < 2) return fallbacks[0] ?? null;

  const provider = providerFor(game.content);
  if (!provider) return fallbacks[0] ?? null;

  const listText = availableIds.map((id) => `${id} (${game.content.items.get(id)?.label ?? id})`).join(', ');
  const appliances = [...ownedAppliances(game, who)];
  const bestDevice = appliances.includes('appliance:skillet') ? 'appliance:skillet' : 'appliance:stovetop';

  let res: Awaited<ReturnType<typeof provider.complete>> | null = null;
  try {
    res = await Promise.race([
      provider.complete({
        context: buildAiContinuityContext(game, { purpose: 'shopping' }).text,
        schemaName: 'chef_fridge_idea',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['title', 'reason', 'ingredients'],
          properties: {
            title: { type: 'string' },
            reason: { type: 'string' },
            ingredients: { type: 'array', items: { type: 'string' } },
          },
        },
        maxTokens: 180,
        temperature: 0.65,
        messages: [
          {
            role: 'system',
            content:
              'You are a warm home-cooking assistant in a life sim. Suggest ONE realistic dish using ONLY 2-4 item IDs from the provided fridge stock. Return concise JSON.',
          },
          {
            role: 'user',
            content: `Fridge stock: ${listText}\nCooking skill: ${Math.round(game.stat(who, 'skill.cooking'))}/100${craving.trim() ? `\nCraving: ${craving.trim()}` : ''}`,
          },
        ],
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
    ]);
  } catch {
    return fallbacks[0] ?? null;
  }

  if (!res || !res.ok || !res.json || typeof res.json !== 'object') return fallbacks[0] ?? null;
  const raw = res.json as { title?: string; reason?: string; ingredients?: string[] };
  const validSet = new Set(availableIds);
  const picked = [...new Set((raw.ingredients ?? []).filter((id) => typeof id === 'string' && validSet.has(id)))].slice(0, 4);
  if (picked.length < 2) return fallbacks[0] ?? null;

  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 48) : '';
  const recipe = buildFreestyleRecipe(game, picked, bestDevice, title);
  return {
    id: `ai.fridge.${picked.join('_')}`,
    tier: game.stat(who, 'skill.cooking') >= 40 ? 'chef' : 'intermediate',
    badge: '✦ AI Chef Idea',
    recipe,
    reason:
      typeof raw.reason === 'string' && raw.reason.trim()
        ? raw.reason.trim().slice(0, 120)
        : `Suggested from your fridge (${picked.map((id) => game.content.items.get(id)?.label ?? id).join(', ')}).`,
    autoScore: resolveAutoCookScore(game, who, recipe),
  };
}
