<script lang="ts">
  import GarmentPieces from './GarmentPieces.svelte';
  import { onDestroy } from 'svelte';
  import type { GarmentDef, SavedOutfit, WardrobeSlotDef } from '@lifesim/engine';
  import {
    SINGLE_ITEM_COOK_SPECS,
    assetStore,
    buildSingleItemRecipe,
    carrySummary,
    checkRecipe,
    buildDesign,
    containerContents,
    designCost,
    currentRoomOf,
    discardSpoiledFood,
    eatKitchenItem,
    executeCookRecipe,
    freshnessOf,
    furnitureInPlace,
    furnitureBookOf,
    furnitureDefOf,
    furnitureLabel,
    homeContainerId,
    homeStorageSummary,
    isPerishableItem,
    isReadyToEatItem,
    moveFurnitureToRoom,
    ownedDesigns,
    packUpFurniture,
    placeFurnitureInRoom,
    pocketDevicesRegistry,
    resolveItemAsset,
    roomsOfPlace,
    scrapDesign,
    setEquippedBag,
    transferStorageItem,
    vehicleCargoSummary,
    worldKitOf,
    type FurnitureDef,
    type FurnitureDesign,
    type WorldKitId,
  } from '@lifesim/bundled';
  import { money } from '@lifesim/engine';
  import { creatorLibrary } from '../lib/creator/creator-library';
  import { designOfRecord } from '../lib/creator/furniture-edit';
  import { needsRoom, type Unplaced } from '../lib/world/furniture-parts';
  import { designPicture } from '../lib/world/furniture-picture';
  import { arranger } from '../lib/world/room-arrange.svelte';
  import { unplacedHere } from '../lib/world/unplaced';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import Pop from './Pop.svelte';

  type TabId = 'bag' | 'closet' | 'fridge' | 'freezer' | 'pantry' | 'general' | 'furnish' | 'vehicle';

  let { initialTab = 'bag', embedded = false }: { initialTab?: TabId; embedded?: boolean } = $props();
  let tab = $state<TabId>('bag');
  let note = $state('');
  let busy = $state(false);
  let assetTick = $state(0);
  const offAssets = assetStore.onChange(() => assetTick++);
  let libTick = $state(0);
  void creatorLibrary.hydrate().then(() => libTick++);
  const offLibrary = creatorLibrary.subscribe(() => libTick++);
  onDestroy(offLibrary);
  /** What the open view of the room found no place for. It is laid out there a moment after something changes. */
  let noRoom = $state.raw<readonly Unplaced[]>([]);
  $effect(() => {
    if (tab !== 'furnish') return;
    const look = () => {
      const now = unplacedHere();
      if (now.map((u) => u.id).join() !== noRoom.map((u) => u.id).join()) noRoom = now;
    };
    look();
    const t = setInterval(look, 500);
    return () => clearInterval(t);
  });
  onDestroy(() => offAssets());
  /** Why the room can't be arranged from here, or null. */
  const arrangeNo = $derived.by(() => {
    session.version;
    arranger.ready;
    return arranger.whyNot();
  });
  function startArranging() {
    const no = arranger.start();
    if (no) note = no;
    else ui.close();
  }

  $effect(() => {
    tab = initialTab;
    note = '';
  });

  const data = $derived.by(() => {
    session.version;
    assetTick;
    const g = session.game!;
    const me = g.player;
    const place = g.place(me.location);
    const atHome = !!me.homeId && me.location === me.homeId;
    const homeId = me.homeId ?? '';
    const rooms = atHome ? roomsOfPlace(place) : [];
    const activeRoom = atHome ? currentRoomOf(g, place.id) : undefined;
    const carry = carrySummary(g, me.id);
    const homeStorage = atHome ? homeStorageSummary(g, me.id) : [];
    const vehicleCargo = vehicleCargoSummary(g, me.id).filter((v) => v.here);
    const placedFurn = atHome && !place.tags.includes('dorm') ? furnitureInPlace(g, homeId) : [];

    // Unplaced furniture owned in bag, home stash, or parked vehicles here
    const furnReg = g.content.customRegistry<FurnitureDef>('furniture');
    const homeStashContents = atHome ? containerContents(g, homeContainerId(homeId, 'general')) : {};
    const readyFurn =
      atHome && !place.tags.includes('dorm') && furnReg
        ? furnReg
            .all()
            .filter(
              (f) =>
                (me.inventory[f.id] ?? 0) > 0 || (homeStashContents[f.id] ?? 0) > 0 || vehicleCargo.some((v) => v.items.some((it) => it.id === f.id)),
            )
            .map((f) => ({
              def: f,
              label: g.content.items.get(f.id)?.label ?? f.name,
              source: (me.inventory[f.id] ?? 0) > 0 ? 'In Bag' : (homeStashContents[f.id] ?? 0) > 0 ? 'In Home Stash' : 'In Vehicle Trunk',
            }))
        : [];

    // Designs of one's own: packed up ones of this life, and ones from the library that aren't in it yet.
    libTick;
    const book = furnitureBookOf(g.content);
    const own = ownedDesigns(g.world);
    const canBuild = atHome && !place.tags.includes('dorm');
    const placedAnywhere = new Set(Object.values((g.world.flags.furniture as Record<string, string[]> | undefined) ?? {}).flat());
    const packedDesigns = canBuild
      ? Object.keys(own)
          .filter((id) => !placedAnywhere.has(id))
          .map((id) => ({ id, label: furnitureLabel(g, id, own[id]!.design.name) }))
      : [];
    const libraryDesigns =
      canBuild && !session.shared
        ? creatorLibrary.byKind('prop').flatMap((r) => {
            const design = r.payload.design ? designOfRecord(r, book) : null;
            return design && !Object.hasOwn(own, design.id) ? [{ design, cost: designCost(g, design) }] : [];
          })
        : [];

    // Wardrobe & outfits
    const opts = g.options();
    const slots = ((g.content.customRegistry<WardrobeSlotDef>('wardrobe-slots')?.all() ?? []) as WardrobeSlotDef[])
      .slice()
      .sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
    const garments = g.content.customRegistry<GarmentDef>('garments');
    const worn = (me.flags.worn as Record<string, string> | undefined) ?? {};
    const savedOutfits = (me.flags.savedOutfits as unknown as SavedOutfit[] | undefined) ?? [];
    const closetContents = atHome ? containerContents(g, homeContainerId(homeId, 'closet')) : {};
    const ownedGarments = garments
      ? garments
          .all()
          .filter((gar) => (me.inventory[gar.id] ?? 0) > 0 || Object.values(worn).includes(gar.id) || (atHome && (closetContents[gar.id] ?? 0) > 0))
      : [];
    const equipOpts = new Map(
      opts.filter((o) => !o.listed && o.category === 'Clothes' && o.variant?.startsWith('equip:')).map((o) => [o.variant!.slice(6), o]),
    );
    const unequipOpts = new Map(
      opts.filter((o) => !o.listed && o.category === 'Clothes' && o.variant?.startsWith('unequip:')).map((o) => [o.variant!.slice(8), o]),
    );
    const wearSavedOpts = opts.filter((o) => o.category === 'Clothes' && o.label.startsWith('Wear outfit:'));

    const snackIds = new Set(
      carry.items
        .filter((it) => {
          const def = g.content.items.get(it.id);
          return def ? isReadyToEatItem(def) : false;
        })
        .map((it) => it.id),
    );

    const thumb = (itemId: string) => {
      const design = furnitureDefOf<FurnitureDef>(g, itemId)?.design;
      if (design) return designPicture(design, book, worldKitOf(g.world)?.id as WorldKitId | undefined);
      const def = g.content.items.get(itemId);
      return def ? resolveItemAsset(def).url : '';
    };

    const devices = pocketDevicesRegistry(g);
    const fresh = (containerKey: string, itemId: string) => freshnessOf(g, containerKey, itemId);
    const hasSpoiledIn = (containerKey: string, items: { id: string }[]) => items.some((it) => fresh(containerKey, it.id).state === 'spoiled');

    const fridge = homeStorage.find((h) => h.kind === 'fridge');
    const freezer = homeStorage.find((h) => h.kind === 'freezer');
    const pantry = homeStorage.find((h) => h.kind === 'pantry');

    return {
      place,
      packedDesigns,
      libraryDesigns,
      pictureOf: (design: FurnitureDesign) => designPicture(design, book, worldKitOf(g.world)?.id as WorldKitId | undefined),
      atHome,
      homeId,
      isDorm: place.tags.includes('dorm'),
      rooms,
      activeRoom,
      carry,
      homeStorage,
      closet: homeStorage.find((h) => h.kind === 'closet'),
      fridge,
      freezer,
      pantry,
      stash: homeStorage.find((h) => h.kind === 'general'),
      vehicleCargo,
      placedFurn,
      readyFurn,
      slots,
      garments,
      worn,
      savedOutfits,
      ownedGarments,
      equipOpts,
      unequipOpts,
      wearSavedOpts,
      snackIds,
      devices,
      thumb,
      fresh,
      bagHasSpoiled: hasSpoiledIn('person', carry.items),
      fridgeHasSpoiled: fridge ? hasSpoiledIn(fridge.containerId, fridge.items) : false,
      pantryHasSpoiled: pantry ? hasSpoiledIn(pantry.containerId, pantry.items) : false,
    };
  });

  function moveItem(from: string, to: string, itemId: string, qty = 1) {
    session.mutate((g) => {
      const r = transferStorageItem(g, g.player.id, from, to, itemId, qty);
      note = r.message;
    });
  }

  function pickBag(bagId: string) {
    session.mutate((g) => setEquippedBag(g, g.player.id, bagId));
    note = 'Switched active carry bag.';
  }

  function eatSnack(itemId: string) {
    session.mutate((g) => {
      const res = eatKitchenItem(g, g.player.id, itemId);
      note = res.message;
    });
  }

  function cookSimpleItem(itemId: string) {
    session.mutate((g) => {
      const rec = buildSingleItemRecipe(g, itemId);
      if (!rec) {
        note = 'Open Kitchen to cook this item.';
        return;
      }
      const chk = checkRecipe(g, g.player.id, rec);
      if (!chk.ok) {
        note = chk.reason ?? 'Cannot cook right now.';
        return;
      }
      const out = executeCookRecipe(g, g.player.id, rec, undefined, 'auto');
      note = out.message;
    });
  }

  function tossSpoiled(containerKey: string, itemId?: string) {
    session.mutate((g) => {
      const r = discardSpoiledFood(g, g.player.id, containerKey, itemId);
      note = r.message;
    });
  }

  function doPlaceFurn(itemId: string, roomId?: string) {
    session.mutate((g) => {
      const res = placeFurnitureInRoom(g, g.player.id, g.player.location, itemId, roomId);
      note = res.message;
    });
  }

  function doBuild(design: FurnitureDesign, roomId?: string) {
    session.mutate((g) => (note = buildDesign(g, g.player.id, g.player.location, design, roomId).message));
  }
  function doScrap(id: string) {
    session.mutate((g) => (note = scrapDesign(g, id).message));
  }

  function doMoveFurn(itemId: string, roomId: string) {
    session.mutate((g) => {
      const res = moveFurnitureToRoom(g, g.player.location, itemId, roomId);
      note = res.message;
    });
  }

  function doPackFurn(itemId: string) {
    session.mutate((g) => {
      const res = packUpFurniture(g, g.player.location, itemId);
      note = res.message;
    });
  }

  async function runKey(key: string | undefined) {
    if (!key || busy) return;
    busy = true;
    note = '';
    try {
      const r = await session.perform(key);
      if (!r.ok && r.reason) note = r.reason;
    } finally {
      busy = false;
    }
  }

  const title = $derived(
    tab === 'closet'
      ? 'Wardrobe & Closet'
      : tab === 'fridge'
        ? 'Home Fridge'
        : tab === 'freezer'
          ? 'Home Freezer'
          : tab === 'pantry'
            ? 'Home Pantry'
            : tab === 'general'
              ? 'Home Stash'
              : tab === 'furnish'
                ? `Furnish ${data.place.name}`
                : tab === 'vehicle'
                  ? 'Vehicle Cargo'
                  : 'Bag & Pockets',
  );
</script>

{#snippet storageBody()}
  <div class="storage-pop">
    <div class="sp-tabs" role="tablist" aria-label="Inventory and storage sections">
      <button type="button" role="tab" aria-selected={tab === 'bag'} onclick={() => (tab = 'bag')}>
        Bag &amp; Pockets ({data.carry.items.reduce((s, i) => s + i.qty, 0)})
      </button>
      {#if data.vehicleCargo.length > 0}
        <button type="button" role="tab" aria-selected={tab === 'vehicle'} onclick={() => (tab = 'vehicle')}>
          Vehicle ({data.vehicleCargo.length})
        </button>
      {/if}
      <span class="sp-tab-sep" aria-hidden="true"></span>
      <button type="button" role="tab" aria-selected={tab === 'closet'} onclick={() => (tab = 'closet')}>
        Wardrobe{data.closet ? ` (${data.closet.usedSlots}/${data.closet.capacity})` : ''}
      </button>
      {#if data.atHome}
        <button type="button" role="tab" aria-selected={tab === 'fridge'} onclick={() => (tab = 'fridge')}>
          Fridge ({data.fridge?.usedSlots ?? 0}/{data.fridge?.capacity ?? 0})
        </button>
        {#if (data.freezer?.capacity ?? 0) > 0}
          <button type="button" role="tab" aria-selected={tab === 'freezer'} onclick={() => (tab = 'freezer')}>
            Freezer ({data.freezer?.usedSlots ?? 0}/{data.freezer?.capacity ?? 0})
          </button>
        {/if}
        <button type="button" role="tab" aria-selected={tab === 'pantry'} onclick={() => (tab = 'pantry')}>
          Pantry ({data.pantry?.usedSlots ?? 0}/{data.pantry?.capacity ?? 0})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'general'} onclick={() => (tab = 'general')}>
          Stash ({data.stash?.usedSlots ?? 0}/{data.stash?.capacity ?? 0})
        </button>
        {#if !data.isDorm}
          <button type="button" role="tab" aria-selected={tab === 'furnish'} onclick={() => (tab = 'furnish')}>
            Furnish ({data.placedFurn.length})
          </button>
        {/if}
      {/if}
    </div>

    {#if note}
      <p class="sp-note" role="status">{note}</p>
    {/if}

    {#if tab === 'bag'}
      <section class="sp-section">
        <div class="carry-stats">
          <div class="stat-pill">
            <span>Pockets</span>
            <strong>{data.carry.pocketUsed} / {data.carry.pocketCapacity} slots</strong>
          </div>
          <div class="stat-pill">
            <span>Active Bag</span>
            <strong>
              {#if data.carry.activeBag}
                {data.carry.activeBag.label} ({data.carry.activeBag.used}/{data.carry.activeBag.capacity})
              {:else}
                None equipped
              {/if}
            </strong>
          </div>
          <div class="stat-pill" class:warn={data.carry.loadLevel === 'heavy' || data.carry.loadLevel === 'overloaded'}>
            <span>Weight</span>
            <strong>{data.carry.totalWeightKg} kg · {data.carry.loadLevel}</strong>
          </div>
        </div>

        {#if data.carry.ownedBags.length > 0}
          <div class="bag-row">
            <span class="mini-label">Switch bag:</span>
            {#each data.carry.ownedBags as bag (bag.id)}
              <button type="button" class="pill-btn" class:active={bag.active} onclick={() => pickBag(bag.id)}>
                {bag.label} ({bag.capacity})
              </button>
            {/each}
          </div>
        {/if}

        {#if data.bagHasSpoiled}
          <div class="sp-head-row">
            <small class="warn-txt">Some perishable food in your bag has spoiled.</small>
            <button type="button" class="act-btn" onclick={() => tossSpoiled('person')}>Toss spoiled</button>
          </div>
        {/if}

        {#if data.carry.items.length === 0}
          <p class="empty">Your pockets and bag are empty.</p>
        {:else}
          <ul class="item-list">
            {#each data.carry.items as item (item.id)}
              {@const fr = data.fresh('person', item.id)}
              <li class="item-row">
                {#if data.thumb(item.id)}
                  <img class="thumb" src={data.thumb(item.id)} alt="" />
                {/if}
                <div class="item-info">
                  <strong>
                    {item.label}
                    {item.qty > 1 ? `×${item.qty}` : ''}
                    {#if data.devices?.get(item.id)}
                      {@const dev = data.devices.get(item.id)!}
                      <span class="device-tag">Device · Tier {dev.tier}</span>
                    {/if}
                    {#if fr.perishable}
                      <span class="fresh-tag {fr.state}">
                        {fr.state === 'spoiled' ? 'Spoiled' : fr.state === 'soon' ? `Use soon (${fr.hoursLeft}h)` : 'Fresh'}
                      </span>
                    {/if}
                  </strong>
                  <small>{item.sizeLabel} · {item.weightKg} kg · in {item.where}</small>
                </div>
                <div class="item-actions">
                  {#if data.devices?.get(item.id)}
                    <button type="button" class="act-btn primary" onclick={(e) => ui.openDevice('home', e.currentTarget)}>Use</button>
                  {/if}
                  {#if fr.state === 'spoiled'}
                    <button type="button" class="act-btn" onclick={() => tossSpoiled('person', item.id)}>Toss</button>
                  {:else if data.snackIds.has(item.id)}
                    <button type="button" class="act-btn primary" onclick={() => eatSnack(item.id)}>Eat</button>
                  {/if}
                  {#if data.atHome}
                    <button
                      type="button"
                      class="act-btn"
                      onclick={() => moveItem('person', homeContainerId(data.homeId, item.suggestedHomeKind), item.id, 1)}
                    >
                      Store ({item.suggestedHomeKind})
                    </button>
                  {/if}
                  {#if data.vehicleCargo[0]}
                    <button type="button" class="act-btn" onclick={() => moveItem('person', data.vehicleCargo[0]!.containerId, item.id, 1)}>
                      → {data.vehicleCargo[0]!.label}
                    </button>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {:else if tab === 'closet'}
      <section class="sp-section">
        <GarmentPieces />
        <h3 class="sub-head">Currently Wearing</h3>
        <div class="slot-grid">
          {#each data.slots as slot (slot.id)}
            {@const gid = data.worn[slot.id]}
            {@const gar = gid ? data.garments?.get(gid) : undefined}
            <div class="slot-card">
              <span class="slot-name">{slot.label}</span>
              <strong>{gar ? gar.label : 'Nothing'}</strong>
              {#if gid && data.unequipOpts.get(slot.id)}
                <button type="button" class="act-btn" disabled={busy} onclick={() => runKey(data.unequipOpts.get(slot.id)?.key)}>Take off</button>
              {/if}
            </div>
          {/each}
        </div>

        {#if data.wearSavedOpts.length > 0}
          <div class="bag-row">
            <span class="mini-label">Saved outfits:</span>
            {#each data.wearSavedOpts as opt (opt.key)}
              <button type="button" class="pill-btn" disabled={busy || !opt.enabled} onclick={() => runKey(opt.key)}>
                {opt.label.replace(/^Wear outfit:\s*/i, '')}
              </button>
            {/each}
          </div>
        {/if}

        <h3 class="sub-head">Your Clothes ({data.ownedGarments.length})</h3>
        {#if data.ownedGarments.length === 0}
          <p class="empty">No spare garments here yet — browse a clothing shop to build your wardrobe.</p>
        {:else}
          <ul class="item-list">
            {#each data.ownedGarments as gar (gar.id)}
              {@const isWorn = Object.values(data.worn).includes(gar.id)}
              {@const eqOpt = data.equipOpts.get(gar.id)}
              <li class="item-row">
                {#if data.thumb(gar.id)}
                  <img class="thumb" src={data.thumb(gar.id)} alt="" />
                {/if}
                <div class="item-info">
                  <strong>{gar.label}</strong>
                  <small>{gar.slot}{isWorn ? ' · Wearing' : ''}</small>
                </div>
                <div class="item-actions">
                  {#if !isWorn && eqOpt}
                    <button type="button" class="act-btn primary" disabled={busy || !eqOpt.enabled} onclick={() => runKey(eqOpt.key)}>Wear</button>
                  {/if}
                  {#if data.atHome && data.closet && (session.game?.player.inventory[gar.id] ?? 0) > 0}
                    <button type="button" class="act-btn" onclick={() => moveItem('person', data.closet!.containerId, gar.id, 1)}>
                      Hang in Closet
                    </button>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {/if}

        {#if data.closet && data.closet.items.length > 0}
          <h3 class="sub-head">Stored in Home Closet ({data.closet.usedSlots}/{data.closet.capacity} slots)</h3>
          <ul class="item-list">
            {#each data.closet.items as it (it.id)}
              <li class="item-row">
                <div class="item-info">
                  <strong>{it.label} {it.qty > 1 ? `×${it.qty}` : ''}</strong>
                  <small>{it.slots} slots</small>
                </div>
                <button type="button" class="act-btn" onclick={() => moveItem(data.closet!.containerId, 'person', it.id, 1)}>Take to Bag</button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {:else if tab === 'fridge' && data.fridge}
      <section class="sp-section">
        <div class="sp-head-row">
          <div>
            <strong>Home Fridge · {data.fridge.usedSlots} / {data.fridge.capacity} slots</strong>
            <small class="sources">
              Keeps perishables &amp; leftovers fresh 4–6 days · {data.fridge.sources.map((s) => `${s.label} (+${s.bonus})`).join(' · ')}
            </small>
          </div>
          <div class="item-actions">
            {#if data.fridgeHasSpoiled}
              <button type="button" class="act-btn" onclick={() => tossSpoiled(data.fridge!.containerId)}>Toss spoiled</button>
            {/if}
            <button type="button" class="act-btn primary" onclick={() => ui.open('kitchen')}>Open Kitchen…</button>
          </div>
        </div>
        {#if data.fridge.items.length === 0}
          <p class="empty">Your fridge is empty. Store chilled produce, dairy, meat, and leftovers here to keep them fresh.</p>
        {:else}
          <ul class="item-list">
            {#each data.fridge.items as it (it.id)}
              {@const fr = data.fresh(data.fridge.containerId, it.id)}
              <li class="item-row">
                {#if data.thumb(it.id)}<img class="thumb" src={data.thumb(it.id)} alt="" />{/if}
                <div class="item-info">
                  <strong>
                    {it.label}
                    {it.qty > 1 ? `×${it.qty}` : ''}
                    {#if fr.perishable}
                      <span class="fresh-tag {fr.state}">
                        {fr.state === 'spoiled' ? 'Spoiled' : fr.state === 'soon' ? `Use soon (${fr.hoursLeft}h)` : `Fresh (${fr.hoursLeft}h)`}
                      </span>
                    {/if}
                  </strong>
                  <small>{it.slots} slots</small>
                </div>
                <div class="item-actions">
                  {#if fr.state === 'spoiled'}
                    <button type="button" class="act-btn" onclick={() => tossSpoiled(data.fridge!.containerId, it.id)}>Toss</button>
                  {:else if data.freezer && data.freezer.capacity > 0}
                    <button type="button" class="act-btn" onclick={() => moveItem(data.fridge!.containerId, data.freezer!.containerId, it.id, 1)}>
                      Freeze
                    </button>
                  {/if}
                  <button type="button" class="act-btn" onclick={() => moveItem(data.fridge!.containerId, 'person', it.id, 1)}>Take to Bag</button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {:else if tab === 'freezer' && data.freezer}
      <section class="sp-section">
        <div class="sp-head-row">
          <div>
            <strong>Home Freezer · {data.freezer.usedSlots} / {data.freezer.capacity} slots</strong>
            <small class="sources">Pauses spoilage (30+ days) for meats, produce, and batch-cooked leftovers.</small>
          </div>
          <button type="button" class="act-btn primary" onclick={() => ui.open('kitchen')}>Open Kitchen…</button>
        </div>
        {#if data.freezer.items.length === 0}
          <p class="empty">Nothing frozen yet. Move perishables or leftovers from your Fridge here to preserve them long-term.</p>
        {:else}
          <ul class="item-list">
            {#each data.freezer.items as it (it.id)}
              <li class="item-row">
                {#if data.thumb(it.id)}<img class="thumb" src={data.thumb(it.id)} alt="" />{/if}
                <div class="item-info">
                  <strong>{it.label} {it.qty > 1 ? `×${it.qty}` : ''} <span class="fresh-tag fresh">Frozen</span></strong>
                  <small>{it.slots} slots</small>
                </div>
                <div class="item-actions">
                  {#if data.fridge}
                    <button type="button" class="act-btn" onclick={() => moveItem(data.freezer!.containerId, data.fridge!.containerId, it.id, 1)}>
                      Move to Fridge
                    </button>
                  {/if}
                  <button type="button" class="act-btn" onclick={() => moveItem(data.freezer!.containerId, 'person', it.id, 1)}>Take to Bag</button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {:else if tab === 'pantry' && data.pantry}
      <section class="sp-section">
        <div class="sp-head-row">
          <div>
            <strong>Home Pantry · {data.pantry.usedSlots} / {data.pantry.capacity} slots</strong>
            <small class="sources">Dry &amp; shelf-stable staples · {data.pantry.sources.map((s) => `${s.label} (+${s.bonus})`).join(' · ')}</small>
          </div>
          <div class="item-actions">
            {#if data.pantryHasSpoiled}
              <button type="button" class="act-btn" onclick={() => tossSpoiled(data.pantry!.containerId)}>Toss spoiled</button>
            {/if}
            <button type="button" class="act-btn primary" onclick={() => ui.open('kitchen')}>Open Kitchen…</button>
          </div>
        </div>
        {#if data.pantry.items.length === 0}
          <p class="empty">Your pantry is empty. Store dry goods (pasta, oats, rice, oil, honey) here.</p>
        {:else}
          <ul class="item-list">
            {#each data.pantry.items as it (it.id)}
              {@const fr = data.fresh(data.pantry.containerId, it.id)}
              <li class="item-row">
                {#if data.thumb(it.id)}<img class="thumb" src={data.thumb(it.id)} alt="" />{/if}
                <div class="item-info">
                  <strong>
                    {it.label}
                    {it.qty > 1 ? `×${it.qty}` : ''}
                    {#if fr.perishable}
                      <span class="fresh-tag {fr.state}">
                        {fr.state === 'spoiled' ? 'Spoiled' : fr.state === 'soon' ? `Use soon (${fr.hoursLeft}h)` : 'Chill soon'}
                      </span>
                    {/if}
                  </strong>
                  <small>{it.slots} slots</small>
                </div>
                <div class="item-actions">
                  {#if fr.state === 'spoiled'}
                    <button type="button" class="act-btn" onclick={() => tossSpoiled(data.pantry!.containerId, it.id)}>Toss</button>
                  {:else}
                    {#if it.id in SINGLE_ITEM_COOK_SPECS}
                      <button type="button" class="act-btn primary" onclick={() => cookSimpleItem(it.id)}>
                        Cook ({SINGLE_ITEM_COOK_SPECS[it.id]!.minutes}m)
                      </button>
                    {/if}
                    {#if isPerishableItem(it.id) && data.fridge}
                      <button type="button" class="act-btn" onclick={() => moveItem(data.pantry!.containerId, data.fridge!.containerId, it.id, 1)}>
                        → Fridge
                      </button>
                    {/if}
                  {/if}
                  <button type="button" class="act-btn" onclick={() => moveItem(data.pantry!.containerId, 'person', it.id, 1)}>Take to Bag</button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {:else if tab === 'general' && data.stash}
      <section class="sp-section">
        <div class="sp-head-row">
          <div>
            <strong>Home Stash · {data.stash.usedSlots} / {data.stash.capacity} slots</strong>
            <small class="sources">{data.stash.sources.map((s) => `${s.label} (+${s.bonus})`).join(' · ')}</small>
          </div>
          {#if !data.isDorm}
            <button type="button" class="act-btn" onclick={() => (tab = 'furnish')}>Furnish Home →</button>
          {/if}
        </div>
        {#if data.stash.items.length === 0}
          <p class="empty">Nothing stored in Home Stash yet. Add bookshelves, desks, or storage benches to expand capacity.</p>
        {:else}
          <ul class="item-list">
            {#each data.stash.items as it (it.id)}
              <li class="item-row">
                {#if data.thumb(it.id)}<img class="thumb" src={data.thumb(it.id)} alt="" />{/if}
                <div class="item-info">
                  <strong>{it.label} {it.qty > 1 ? `×${it.qty}` : ''}</strong>
                  <small>{it.slots} slots · {it.weightKg} kg</small>
                </div>
                <button type="button" class="act-btn" onclick={() => moveItem(data.stash!.containerId, 'person', it.id, 1)}>Take to Bag</button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {:else if tab === 'furnish'}
      <section class="sp-section">
        {#if arrangeNo === null}
          <button type="button" class="act-btn primary" data-testid="arrange-room" onclick={startArranging}>Arrange this room</button>
        {:else}
          <p class="empty">{arrangeNo}</p>
        {/if}
        <h3 class="sub-head">Ready to Place ({data.readyFurn.length})</h3>
        {#if data.readyFurn.length === 0}
          <p class="empty">Buy furniture or kitchen appliances at the Furniture Shop to place them in your rooms.</p>
        {:else}
          <ul class="item-list">
            {#each data.readyFurn as rf (rf.def.id)}
              <li class="item-row">
                {#if data.thumb(rf.def.id)}<img class="thumb" src={data.thumb(rf.def.id)} alt="" />{/if}
                <div class="item-info">
                  <strong>{rf.label}</strong>
                  <small>{rf.source}</small>
                </div>
                <div class="item-actions">
                  {#if data.activeRoom}
                    <button type="button" class="act-btn primary" onclick={() => doPlaceFurn(rf.def.id, data.activeRoom!.id)}>
                      Place in {data.activeRoom.name}
                    </button>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {/if}

        {#if data.packedDesigns.length || data.libraryDesigns.length}
          <h3 class="sub-head">Made by you</h3>
          <ul class="item-list" data-testid="own-designs">
            {#each data.packedDesigns as d (d.id)}
              <li class="item-row">
                <img class="thumb" src={data.thumb(d.id)} alt="" />
                <div class="item-info"><strong>{d.label}</strong><small>Packed up</small></div>
                <div class="item-actions">
                  <button type="button" class="act-btn primary" onclick={() => doPlaceFurn(d.id, data.activeRoom?.id)}>
                    Place in {data.activeRoom?.name ?? data.place.name}
                  </button>
                  <button type="button" class="act-btn" onclick={() => doScrap(d.id)}>Scrap</button>
                </div>
              </li>
            {/each}
            {#each data.libraryDesigns as { design, cost } (design.id)}
              <li class="item-row">
                <img class="thumb" src={data.pictureOf(design)} alt="" />
                <div class="item-info"><strong>{design.name}</strong><small>From My Library{cost ? ` · ${money(cost)}` : ''}</small></div>
                <div class="item-actions">
                  <button type="button" class="act-btn primary" onclick={() => doBuild(design, data.activeRoom?.id)}>
                    Place in {data.activeRoom?.name ?? data.place.name}
                  </button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
        {#if !data.isDorm}
          <button type="button" class="act-btn" data-testid="design-furniture" onclick={() => (window.location.hash = '#creator-studio/props')}>
            Make your own furniture
          </button>
        {/if}

        <h3 class="sub-head">Placed in {data.place.name} ({data.placedFurn.length})</h3>
        {#if data.placedFurn.length === 0}
          <p class="empty">Bare walls for now — once you place furniture, you can move it between rooms right here.</p>
        {:else}
          <ul class="item-list">
            {#each data.placedFurn as pf (pf.id)}
              <li class="item-row furn-row">
                {#if data.thumb(pf.id)}<img class="thumb" src={data.thumb(pf.id)} alt="" />{/if}
                <div class="item-info">
                  <strong>{pf.label}</strong>
                  <small>{pf.bonusSummary || 'Home comfort'}</small>
                  {#each noRoom.filter((u) => u.id === pf.id) as u (u.id)}<small class="no-room" role="status">{needsRoom(u)}</small>{/each}
                  <div class="room-move-pills">
                    {#each data.rooms as rm (rm.id)}
                      <button
                        type="button"
                        class="mini-room-btn"
                        class:active={pf.roomId === rm.id}
                        aria-pressed={pf.roomId === rm.id}
                        onclick={() => doMoveFurn(pf.id, rm.id)}
                      >
                        {rm.name}
                      </button>
                    {/each}
                  </div>
                </div>
                <button type="button" class="act-btn" onclick={() => doPackFurn(pf.id)}>Pack up</button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {:else if tab === 'vehicle'}
      <section class="sp-section">
        {#each data.vehicleCargo as vc (vc.uid)}
          <div class="sp-head-row">
            <div>
              <strong>{vc.label} · {vc.usedSlots} / {vc.capacity} slots</strong>
              <small class="sources">Max item size: {vc.maxSize} · Parked outside</small>
            </div>
          </div>
          {#if vc.items.length === 0}
            <p class="empty">Trunk is empty. Switch to Bag &amp; Pockets to load items in.</p>
          {:else}
            <ul class="item-list">
              {#each vc.items as it (it.id)}
                <li class="item-row">
                  <div class="item-info">
                    <strong>{it.label} {it.qty > 1 ? `×${it.qty}` : ''}</strong>
                    <small>{it.slots} slots · {it.weightKg} kg</small>
                  </div>
                  <button type="button" class="act-btn" onclick={() => moveItem(vc.containerId, 'person', it.id, 1)}>Take to Bag</button>
                </li>
              {/each}
            </ul>
          {/if}
        {/each}
      </section>
    {/if}
  </div>
{/snippet}

{#if embedded}
  <div class="storage-embedded">{@render storageBody()}</div>
{:else}
  <Pop {title} wide>{@render storageBody()}</Pop>
{/if}

<style>
  .storage-pop {
    display: grid;
    gap: 0.75rem;
  }
  .sp-tabs {
    display: flex;
    flex-wrap: wrap;
    overflow-x: visible;
    align-items: center;
    gap: 0.32rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--line);
  }
  .sp-tab-sep {
    flex: none;
    width: 1px;
    height: 1.35rem;
    background: var(--line);
    margin: 0 0.1rem;
  }
  .sp-tabs button {
    flex: none;
    white-space: nowrap;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 999px;
    padding: 0.28rem 0.62rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  @media (max-width: 640px) {
    .sp-tab-sep {
      display: none;
    }
    .sp-tabs button {
      min-height: 2.25rem;
    }
  }
  .sp-tabs button[aria-selected='true'] {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .sp-note {
    margin: 0;
    padding: 0.45rem 0.65rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border-left: 3px solid var(--sodium);
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .sp-section {
    display: grid;
    gap: 0.65rem;
  }
  .carry-stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 0.45rem;
  }
  .stat-pill {
    padding: 0.45rem 0.65rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.1rem;
  }
  .stat-pill span {
    font-size: 0.7rem;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .stat-pill strong {
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .stat-pill.warn {
    border-color: var(--warn);
  }
  .bag-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .mini-label {
    font-size: var(--t-xs);
    color: var(--muted);
    font-weight: 600;
  }
  .pill-btn {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: 999px;
    padding: 0.22rem 0.6rem;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .pill-btn.active {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .sp-head-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .sources {
    display: block;
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .sub-head {
    margin: 0.2rem 0 0;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .slot-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
    gap: 0.4rem;
  }
  .slot-card {
    padding: 0.45rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.25rem;
  }
  .slot-name {
    font-size: 0.68rem;
    color: var(--muted);
    text-transform: uppercase;
  }
  .slot-card strong {
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .item-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .item-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .thumb {
    width: 2.1rem;
    height: 2.1rem;
    object-fit: contain;
    border-radius: var(--r-sm);
    background: var(--raised);
    flex: none;
  }
  .item-info {
    flex: 1;
    min-width: 9rem;
    display: grid;
    gap: 0.15rem;
  }
  .item-info strong {
    font-size: var(--t-sm);
    color: var(--paper);
  }
  .item-info small {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .item-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .act-btn {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: var(--r-sm);
    padding: 0.28rem 0.6rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .act-btn:hover:enabled {
    border-color: var(--sodium);
  }
  .act-btn.primary {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .room-move-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: 0.2rem;
  }
  .mini-room-btn {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: 999px;
    padding: 0.14rem 0.48rem;
    font-size: 0.7rem;
    font-weight: 600;
    cursor: pointer;
  }
  .mini-room-btn.active {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
    font-weight: 700;
  }
  .no-room {
    color: var(--warn, #f0b35a);
  }
  .empty {
    margin: 0.25rem 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .warn-txt {
    color: var(--warn);
    font-size: var(--t-xs);
    font-weight: 600;
  }
  .fresh-tag {
    display: inline-block;
    margin-left: 0.3rem;
    padding: 0.06rem 0.4rem;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 700;
    vertical-align: middle;
  }
  .fresh-tag.fresh {
    background: rgba(94, 184, 128, 0.16);
    color: var(--good);
  }
  .fresh-tag.soon {
    background: rgba(232, 176, 74, 0.2);
    color: var(--warn);
  }
  .fresh-tag.spoiled {
    background: rgba(220, 96, 84, 0.24);
    color: var(--bad);
  }
  .device-tag {
    display: inline-block;
    margin-left: 0.3rem;
    padding: 0.06rem 0.42rem;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 700;
    vertical-align: middle;
    background: color-mix(in srgb, var(--sodium) 18%, transparent);
    color: var(--sodium);
    border: 1px solid color-mix(in srgb, var(--sodium) 35%, transparent);
  }
  .storage-embedded {
    width: 100%;
  }
  @media (max-width: 640px) {
    .carry-stats {
      grid-template-columns: 1fr;
    }
    .slot-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-height: 460px) {
    .carry-stats,
    .slot-grid {
      gap: 0.4rem;
    }
  }
  @media (pointer: coarse) {
    .storage-embedded button {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
