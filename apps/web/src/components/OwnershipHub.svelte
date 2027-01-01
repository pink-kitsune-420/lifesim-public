<script lang="ts">
  import GarmentPieces from './GarmentPieces.svelte';
  import { onDestroy, type Component } from 'svelte';
  import { ADULT_AGE, money, type EquipmentDef, type GarmentDef, type SavedOutfit, type WardrobeSlotDef } from '@lifesim/engine';
  import {
    acquireBusiness,
    addSupplyContract,
    assetStore,
    assignHouseholdChore,
    availableBusinessListings,
    businessLoanOffer,
    businessSupplyOptions,
    carrySummary,
    containerContents,
    contributeHouseholdPool,
    designateAdultHeir,
    eligibleBusinessCandidates,
    fireBusinessStaff,
    furnitureBookOf,
    furnitureDefOf,
    hireBusinessStaff,
    homeContainerId,
    homeStorageSummary,
    playerBusinessesOf,
    playerHouseholdOf,
    resolveItemAsset,
    setBusinessPolicy,
    setEquippedBag,
    takeBusinessLoan,
    transferStorageItem,
    workOwnerShift,
    clothesOn,
    upkeepOf,
    upkeepWords,
    vehicleCargoSummary,
    type BusinessShift,
    type BusinessStaffRole,
    type FurnitureDesign,
    type HouseholdChoreTask,
  } from '@lifesim/bundled';
  import { designPicture } from '../lib/world/furniture-picture';
  import { session } from '../lib/session.svelte';
  import WorkshopPlantPanel from './WorkshopPlantPanel.svelte';
  import RoleComposerPanel from './RoleComposerPanel.svelte';
  import StructuresFleetPanel from './StructuresFleetPanel.svelte';
  let LookStudioComp = $state<Component<{ onClose: () => void }> | null>(null);
  $effect(() => {
    if (lookStudioOpen && !LookStudioComp) {
      import('./LookStudioModal.svelte').then((m) => (LookStudioComp = m.default));
    }
  });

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
    design?: FurnitureDesign;
  }
  interface VehicleMeta {
    id: string;
    label: string;
    price: number;
    parks: boolean;
    speedKmh?: number;
    rainProtected?: boolean;
    costPerKm?: number;
    cargo?: { capacity: number; maxSize: 'medium' | 'large' | 'bulky' };
  }

  interface BizDraft {
    npcId: string;
    role: BusinessStaffRole;
    shift: BusinessShift;
    wage: number;
    facId: string;
    itemId: string;
  }

  let tab = $state<'wardrobe' | 'carry' | 'equipment' | 'home' | 'rides' | 'businesses'>('wardrobe');
  let bizDrafts = $state<Record<string, BizDraft>>({});
  let poolAmount = $state(25);
  let selectedHeirId = $state('');

  const DEFAULT_BIZ_DRAFT: Readonly<BizDraft> = Object.freeze({
    npcId: '',
    role: 'clerk',
    shift: 'day',
    wage: 26,
    facId: '',
    itemId: '',
  });

  function readDraft(bizId: string): BizDraft {
    return bizDrafts[bizId] ?? (DEFAULT_BIZ_DRAFT as BizDraft);
  }

  function patchDraft(bizId: string, patch: Partial<BizDraft>): void {
    const cur = bizDrafts[bizId] ?? DEFAULT_BIZ_DRAFT;
    bizDrafts = { ...bizDrafts, [bizId]: { ...cur, ...patch } };
  }
  let lookStudioOpen = $state(false);
  let outfitName = $state('');
  let busy = $state(false);
  let note = $state('');
  let assetTick = $state(0);
  const offAssets = assetStore.onChange(() => assetTick++);
  onDestroy(() => offAssets());

  const data = $derived.by(() => {
    session.version;
    assetTick;
    const g = session.game!;
    const me = g.player;
    const opts = g.options();
    const slots = ((g.content.customRegistry<WardrobeSlotDef>('wardrobe-slots')?.all() ?? []) as WardrobeSlotDef[])
      .slice()
      .sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
    const garments = g.content.customRegistry<GarmentDef>('garments');
    const equipReg = g.content.customRegistry<EquipmentDef>('equipment');
    const furnReg = g.content.customRegistry<FurnitureMeta>('furniture');
    const vehReg = g.content.customRegistry<VehicleMeta>('vehicles');

    const worn = (me.flags.worn as Record<string, string> | undefined) ?? {};
    const savedOutfits = (me.flags.savedOutfits as unknown as SavedOutfit[] | undefined) ?? [];
    const atHome = !!me.homeId && me.location === me.homeId;
    const closetContents = me.homeId ? containerContents(g, homeContainerId(me.homeId, 'closet')) : {};
    const ownedGarments = garments
      ? garments
          .all()
          .filter((gar) => (me.inventory[gar.id] ?? 0) > 0 || Object.values(worn).includes(gar.id) || (atHome && (closetContents[gar.id] ?? 0) > 0))
      : [];
    const equipOpts = opts.filter((o) => !o.listed && o.category === 'Clothes' && o.variant?.startsWith('equip:'));
    const unequipOpts = opts.filter((o) => !o.listed && o.category === 'Clothes' && o.variant?.startsWith('unequip:'));
    const wearSavedOpts = opts.filter((o) => o.category === 'Clothes' && o.label.startsWith('Wear outfit:'));

    const homeStashContents = me.homeId ? containerContents(g, homeContainerId(me.homeId, 'general')) : {};
    const ownedEquip = equipReg ? equipReg.all().filter((e) => (me.inventory[e.id] ?? 0) > 0 || (atHome && (homeStashContents[e.id] ?? 0) > 0)) : [];
    const sellEquipOpts = new Map(
      opts.filter((o) => !o.listed && o.category === 'Shop' && /^Sell /i.test(o.label) && o.variant).map((o) => [o.variant!, o]),
    );

    const homeId = me.homeId ?? '';
    const homePlace = g.world.places[homeId];
    const placedIds = ((g.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[homeId] ?? [];
    const placedFurn = placedIds.map((id) => furnitureDefOf<FurnitureMeta>(g, id)).filter((d): d is FurnitureMeta => !!d);
    const vehicleCargo = vehicleCargoSummary(g, me.id);
    const parkedHereCargo = vehicleCargo.filter((v) => v.here);
    const invFurn = furnReg
      ? furnReg
          .all()
          .filter(
            (f) =>
              (me.inventory[f.id] ?? 0) > 0 ||
              (homeStashContents[f.id] ?? 0) > 0 ||
              parkedHereCargo.some((v) => v.items.some((it) => it.id === f.id)),
          )
      : [];
    const carry = carrySummary(g, me.id);
    const homeStorage = homeStorageSummary(g, me.id);
    const setupFurnOpts = new Map(
      opts.filter((o) => o.category === 'Home' && o.label.startsWith('Set up ') && o.variant).map((o) => [o.variant!, o]),
    );
    const sellFurnOpts = new Map(
      opts.filter((o) => !o.listed && o.category === 'Home' && /^Sell /i.test(o.label) && o.variant).map((o) => [o.variant!, o]),
    );

    const ownedVehicles = ((me.flags.vehicles as unknown as { uid: string; kind: string; at: string | null; stolen?: boolean }[] | undefined) ?? [])
      .filter((v) => !v.stolen)
      .map((v) => ({
        ...v,
        def: vehReg?.get(v.kind),
        where: v.at === null ? 'With you' : v.at === me.location ? 'Parked here' : `At ${g.world.places[v.at]?.name ?? 'another spot'}`,
        sellOpt: opts.find((o) => !o.listed && o.category === 'Shop' && o.variant === v.uid),
      }));

    // How each thing they have on is holding up, in a few words.
    const upkeep = new Map(clothesOn(g, me.id).map((c) => [c.id, upkeepWords(g, upkeepOf(g, me.id, c))]));
    const everyday = !(worn.top && worn.bottom) ? upkeep.values().next().value : '';

    const hasIndustry = g.content.isLoaded('industry');
    const hasBank = g.content.isLoaded('bank');
    const ownedBusinesses = hasIndustry ? playerBusinessesOf(g, me.id) : [];
    const businessListings = hasIndustry ? availableBusinessListings(g) : [];
    const hireCandidatesByBiz: Record<string, ReturnType<typeof eligibleBusinessCandidates>> = {};
    if (hasIndustry) {
      for (const b of ownedBusinesses) hireCandidatesByBiz[b.id] = eligibleBusinessCandidates(g, b.id);
    }
    const adultHeirCandidates = Object.values(g.world.characters).filter((c) => !c.isPlayer && (c.age ?? 0) >= ADULT_AGE);
    const supplyOpts = hasIndustry ? businessSupplyOptions(g) : [];
    const loanOffer = hasBank ? businessLoanOffer(g) : null;
    const household = g.content.isLoaded('social') ? playerHouseholdOf(g, me.id) : null;
    const rumorDigest = ((g.world.flags.facts as { text?: string; juicy?: number }[] | undefined) ?? [])
      .filter((f) => (f?.juicy ?? 0) >= 3 && typeof f.text === 'string')
      .slice(-3)
      .reverse();

    return {
      slots,
      garments,
      worn,
      upkeep,
      everyday,
      savedOutfits,
      ownedGarments,
      equipOpts,
      unequipOpts,
      wearSavedOpts,
      ownedEquip,
      sellEquipOpts,
      homePlace,
      placedFurn,
      invFurn,
      setupFurnOpts,
      sellFurnOpts,
      ownedVehicles,
      hasLicence: !!me.flags.drivingLicence,
      atHome,
      carry,
      homeStorage,
      vehicleCargo,
      parkedHereCargo,
      hasIndustry,
      ownedBusinesses,
      businessListings,
      hireCandidatesByBiz,
      adultHeirCandidates,
      supplyOpts,
      loanOffer,
      household,
      rumorDigest,
    };
  });

  function bizAcquire(listingId: string, tenure: 'owned' | 'leased', finance = false) {
    session.mutate((g) => {
      const listing = availableBusinessListings(g).find((l) => l.id === listingId);
      if (!listing) return;
      if (finance && g.content.isLoaded('bank')) {
        const loan = takeBusinessLoan(g, listing.name);
        if (!loan.ok) {
          note = loan.message;
          return;
        }
        const r = acquireBusiness(g, g.player.id, listingId, 'owned', { loanBillId: loan.billId, dailyLoanShare: loan.dailyShare });
        note = r.ok ? `Financed & acquired ${listing.name}!` : (r.reason ?? 'Could not acquire business.');
      } else {
        const r = acquireBusiness(g, g.player.id, listingId, tenure);
        note = r.ok ? `${tenure === 'owned' ? 'Bought' : 'Leased'} ${listing.name}.` : (r.reason ?? 'Could not acquire business.');
      }
    });
  }

  function bizHire(businessId: string) {
    const d = readDraft(businessId);
    const cands = data.hireCandidatesByBiz[businessId] ?? [];
    const npcId = d.npcId || cands[0]?.id;
    if (!npcId) return;
    session.mutate((g) => {
      const r = hireBusinessStaff(g, businessId, npcId, d.role, d.shift, d.wage);
      note = r.ok ? `Hired staff onto roster.` : (r.reason ?? 'Could not hire.');
      if (r.ok) patchDraft(businessId, { npcId: '' });
    });
  }

  function bizAddContract(businessId: string) {
    const d = readDraft(businessId);
    const fac = data.supplyOpts.find((f) => f.facilityId === d.facId) ?? data.supplyOpts[0];
    const itemId = d.itemId || fac?.items[0]?.id;
    if (!fac || !itemId) return;
    session.mutate((g) => {
      const r = addSupplyContract(g, businessId, fac.facilityId, itemId, 3);
      note = r.ok ? `Added wholesale contract from ${fac.facilityName}.` : (r.reason ?? 'Could not add contract.');
    });
  }

  function hhContribute() {
    const amt = Number(poolAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    session.mutate((g) => {
      const r = contributeHouseholdPool(g, g.player.id, amt);
      note = r.ok ? `Contributed ${money(amt)} to household pool.` : (r.reason ?? 'Could not contribute.');
    });
  }

  function hhRotateChores() {
    const hh = data.household;
    if (!hh || !hh.members.length) {
      note = 'Add an adult household member before rotating chores.';
      return;
    }
    const order: readonly HouseholdChoreTask[] = ['cooking', 'cleaning', 'gardening'];
    session.mutate((g) => {
      for (const m of hh.members) {
        const cur = hh.chores.find((c) => c.npcId === m.npcId)?.task ?? 'cooking';
        const nextTask = order[(order.indexOf(cur) + 1) % order.length]!;
        assignHouseholdChore(g, hh.homeId, m.npcId, nextTask);
      }
      note = 'Rotated household chores among adult members.';
    });
  }

  function hhSetHeir() {
    const heirId = selectedHeirId || data.adultHeirCandidates[0]?.id;
    if (!heirId) return;
    session.mutate((g) => {
      const r = designateAdultHeir(g, g.player.id, heirId);
      note = r.ok ? `Designated ${g.world.characters[heirId]?.name ?? heirId} as adult (18+) heir.` : (r.reason ?? 'Could not designate heir.');
    });
  }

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

  function saveCurrentOutfit() {
    const clean = outfitName.trim().slice(0, 28);
    if (!clean || !Object.keys(data.worn).length || !session.game) return;
    const id = 'outfit-' + Date.now();
    session.game.emit('style.save-outfit', { who: session.game.player.id, outfit: { id, name: clean, slots: { ...data.worn } } });
    session.version++;
    outfitName = '';
    note = `Saved “${clean}” to your quick-change outfits.`;
  }
</script>

<section class="ownership" aria-label="Possessions and lifestyle">
  <div class="own-tabs" role="tablist" aria-label="Ownership categories">
    <button type="button" role="tab" aria-selected={tab === 'wardrobe'} onclick={() => (tab = 'wardrobe')}>
      Wardrobe{#if data.ownedGarments.length}
        · {data.ownedGarments.length}{/if}
    </button>
    <button type="button" role="tab" aria-selected={tab === 'carry'} onclick={() => (tab = 'carry')}>
      Carry &amp; Storage{#if data.carry.items.length}
        · {data.carry.items.length}{/if}
    </button>
    <button type="button" role="tab" aria-selected={tab === 'equipment'} onclick={() => (tab = 'equipment')}>
      Gear{#if data.ownedEquip.length}
        · {data.ownedEquip.length}{/if}
    </button>
    <button type="button" role="tab" aria-selected={tab === 'home'} onclick={() => (tab = 'home')}>
      Home{#if data.placedFurn.length}
        · {data.placedFurn.length}{/if}
    </button>
    <button type="button" role="tab" aria-selected={tab === 'rides'} onclick={() => (tab = 'rides')}>
      Rides{#if data.ownedVehicles.length}
        · {data.ownedVehicles.length}{/if}
    </button>
    <button type="button" role="tab" aria-selected={tab === 'businesses'} onclick={() => (tab = 'businesses')}>
      {data.hasIndustry ? 'Businesses' : 'Workshops'}{#if data.ownedBusinesses.length}
        · {data.ownedBusinesses.length}{/if}
    </button>
  </div>

  {#if note}<p class="note" role="status">{note}</p>{/if}

  {#if tab === 'wardrobe'}
    <div class="pane">
      <div style="display:flex; justify-content:flex-end; margin-bottom:0.45rem;">
        <button type="button" class="mini" onclick={() => (lookStudioOpen = true)}>Edit Look &amp; Outfit</button>
      </div>
      <GarmentPieces />
      {#if data.everyday}<p class="muted" data-testid="outfit-condition">What you have on underneath: {data.everyday}.</p>{/if}
      {#if data.slots.length}
        <div class="slot-grid">
          {#each data.slots as sl (sl.id)}
            {@const wornId = data.worn[sl.id]}
            {@const wornDef = wornId ? data.garments?.get(wornId) : undefined}
            {@const choices = data.ownedGarments.filter((g) => g.slot === sl.id)}
            {@const unequip = data.unequipOpts.find((o) => o.variant === `unequip:${sl.id}`)}
            <div class="card">
              <div class="card-head">
                <div class="title-with-art">
                  {#if wornDef}
                    <img
                      class="own-thumb"
                      src={resolveItemAsset({ id: wornDef.id, label: wornDef.label, category: 'Clothes', slot: wornDef.slot }).url}
                      alt=""
                      loading="lazy"
                    />
                  {/if}
                  <strong>{sl.label}</strong>
                </div>
                <span class="val">{wornDef?.label ?? 'Everyday / none'}</span>
                {#if wornId && data.upkeep.get(wornId)}<small class="muted" data-testid="garment-condition">{data.upkeep.get(wornId)}</small>{/if}
              </div>
              {#if choices.length}
                <div class="btn-wrap">
                  {#each choices as gar (gar.id)}
                    {@const isWorn = wornId === gar.id}
                    {@const opt = data.equipOpts.find((o) => o.variant === `equip:${gar.id}`)}
                    {#if isWorn}
                      <button
                        type="button"
                        class="mini on"
                        disabled={busy || !unequip?.enabled}
                        title={unequip?.reason}
                        onclick={() => runKey(unequip?.key)}
                      >
                        {gar.label} ×
                      </button>
                    {:else}
                      <button type="button" class="mini" disabled={busy || !opt?.enabled} title={opt?.reason} onclick={() => runKey(opt?.key)}>
                        Wear {gar.label}
                      </button>
                    {/if}
                  {/each}
                </div>
              {:else}
                <small class="muted">Visit a clothes shop to expand this slot.</small>
              {/if}
            </div>
          {/each}
        </div>

        {#if Object.keys(data.worn).length}
          <form
            class="save-outfit"
            onsubmit={(e) => {
              e.preventDefault();
              saveCurrentOutfit();
            }}
          >
            <input type="text" bind:value={outfitName} maxlength="28" placeholder="Name current look (e.g. Rainy commute)…" />
            <button type="submit" class="mini" disabled={!outfitName.trim()}>Save outfit</button>
          </form>
        {/if}
        {#if data.wearSavedOpts.length}
          <div class="btn-wrap">
            {#each data.wearSavedOpts as opt (opt.key)}
              <button type="button" class="mini" disabled={busy || !opt.enabled} onclick={() => runKey(opt.key)}>{opt.label}</button>
            {/each}
          </div>
        {/if}
      {:else}
        <p class="muted">Wardrobe slots are not active in this world.</p>
      {/if}
    </div>
  {:else if tab === 'carry'}
    <div class="pane">
      <div class="card carry-summary">
        <div class="card-head">
          <strong>On Your Person</strong>
          <span class="load-pill {data.carry.loadLevel}">
            {data.carry.loadLabel} · {data.carry.totalWeightKg} kg
            {#if data.carry.energyMultiplier > 1}(+{Math.round((data.carry.energyMultiplier - 1) * 100)}% travel stamina){/if}
          </span>
        </div>
        <div class="meter-grid">
          <div class="meter-box">
            <div class="card-head">
              <strong>Pockets</strong>
              <span class="val">{data.carry.pocketUsed} / {data.carry.pocketCapacity} (max {data.carry.pocketMaxSize})</span>
            </div>
            <progress max={Math.max(1, data.carry.pocketCapacity)} value={data.carry.pocketUsed}></progress>
            <small class="muted">
              {data.carry.pocketSources.map((s) => `${s.label} (${s.count} ${s.maxSize})`).join(' · ')}
            </small>
          </div>
          <div class="meter-box">
            <div class="card-head">
              <strong>{data.carry.activeBag ? data.carry.activeBag.label : 'Carry Bag'}</strong>
              <span class="val">
                {data.carry.activeBag
                  ? `${data.carry.activeBag.used} / ${data.carry.activeBag.capacity} (max ${data.carry.activeBag.maxSize})`
                  : 'None equipped'}
              </span>
            </div>
            {#if data.carry.activeBag}
              <progress max={data.carry.activeBag.capacity} value={data.carry.activeBag.used}></progress>
            {:else}
              <small class="muted">Pick up a tote, daypack, messenger bag, or duffel at a gear shop to carry medium &amp; large items.</small>
            {/if}
            {#if data.carry.ownedBags.length > 1}
              <div class="btn-wrap">
                {#each data.carry.ownedBags as b (b.id)}
                  <button type="button" class="mini" class:on={b.active} onclick={() => pickBag(b.id)}>{b.label}</button>
                {/each}
              </div>
            {/if}
          </div>
        </div>
      </div>

      {#if data.carry.items.length}
        <div class="list-grid">
          {#each data.carry.items as it (it.id)}
            <div class="card">
              <div class="card-head">
                <div class="title-with-art">
                  <img class="own-thumb" src={resolveItemAsset({ id: it.id, label: it.label }).url} alt="" loading="lazy" />
                  <strong>{it.label}{it.qty > 1 ? ` ×${it.qty}` : ''}</strong>
                </div>
                <span class="val">{it.sizeLabel} · {it.weightKg} kg</span>
              </div>
              <div class="btn-wrap">
                <span class="tag" class:warn-tag={it.where === 'overflow'}>
                  {it.where === 'pockets' ? 'In pockets' : it.where === 'bag' ? 'In bag' : it.where === 'hands' ? 'In hands' : 'Overloaded'}
                </span>
                {#if data.atHome}
                  {@const targetHome = data.homeStorage.find((h) => h.kind === it.suggestedHomeKind) ?? data.homeStorage[2]}
                  {#if targetHome}
                    <button type="button" class="mini" onclick={() => moveItem('person', targetHome.containerId, it.id, 1)}>
                      → {targetHome.label.replace(/^Home /, '')}
                    </button>
                  {/if}
                  {#if it.suggestedHomeKind !== 'general' && data.homeStorage[2]}
                    <button type="button" class="mini" onclick={() => moveItem('person', data.homeStorage[2]!.containerId, it.id, 1)}>
                      → Stash
                    </button>
                  {/if}
                {/if}
                {#each data.parkedHereCargo as veh (veh.uid)}
                  <button type="button" class="mini" onclick={() => moveItem('person', veh.containerId, it.id, 1)}>
                    → {veh.label}
                  </button>
                {/each}
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <p class="muted">Pockets and hands are empty — light on your feet!</p>
      {/if}

      {#if data.homeStorage.length}
        <h4 class="sub-section">
          Home Storage {#if !data.atHome}<span class="muted">(go home to move items)</span>{/if}
        </h4>
        <div class="list-grid">
          {#each data.homeStorage as box (box.containerId)}
            <div class="card">
              <div class="card-head">
                <strong>{box.label}</strong>
                <span class="val">{box.usedSlots} / {box.capacity} slots</span>
              </div>
              <progress max={Math.max(1, box.capacity)} value={box.usedSlots}></progress>
              <small class="muted">{box.sources.map((s) => `${s.label} (+${s.bonus})`).join(' · ')}</small>
              {#if box.items.length}
                <div class="btn-wrap">
                  {#each box.items as it (it.id)}
                    <button
                      type="button"
                      class="mini"
                      disabled={!data.atHome}
                      title={data.atHome ? `Take ${it.label}` : 'Go home to retrieve'}
                      onclick={() => moveItem(box.containerId, 'person', it.id, 1)}
                    >
                      ← {it.label}{it.qty > 1 ? ` ×${it.qty}` : ''}
                    </button>
                  {/each}
                </div>
              {:else}
                <small class="muted">Empty. Buy storage furniture (wardrobe, dresser, pantry rack, bookshelf) to expand.</small>
              {/if}
            </div>
          {/each}
        </div>
      {/if}

      {#if data.vehicleCargo.length}
        <h4 class="sub-section">Vehicle Trunks &amp; Baskets</h4>
        <div class="list-grid">
          {#each data.vehicleCargo as veh (veh.uid)}
            <div class="card">
              <div class="card-head">
                <strong>{veh.label}</strong>
                <span class="val">{veh.usedSlots} / {veh.capacity} (max {veh.maxSize})</span>
              </div>
              <progress max={Math.max(1, veh.capacity)} value={veh.usedSlots}></progress>
              <small class="muted">{veh.here ? 'Parked here — ready to load/unload.' : 'Parked elsewhere.'}</small>
              {#if veh.items.length}
                <div class="btn-wrap">
                  {#each veh.items as it (it.id)}
                    <button type="button" class="mini" disabled={!veh.here} onclick={() => moveItem(veh.containerId, 'person', it.id, 1)}>
                      ← {it.label}{it.qty > 1 ? ` ×${it.qty}` : ''}
                    </button>
                  {/each}
                </div>
              {:else}
                <small class="muted">Cargo space is empty.</small>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {:else if tab === 'equipment'}
    <div class="pane">
      {#if data.ownedEquip.length}
        <div class="list-grid">
          {#each data.ownedEquip as eq (eq.id)}
            {@const sellOpt = data.sellEquipOpts.get(eq.id)}
            <div class="card">
              <div class="card-head">
                <div class="title-with-art">
                  <img
                    class="own-thumb"
                    src={resolveItemAsset({ id: eq.id, label: eq.label, category: 'Gear', slot: eq.slot }).url}
                    alt=""
                    loading="lazy"
                  />
                  <strong>{eq.label}</strong>
                </div>
                <span class="val">{eq.slot}</span>
              </div>
              <p class="desc">{eq.description}</p>
              <div class="btn-wrap">
                {#each eq.effects?.unlocksTags ?? [] as tag (tag)}
                  <span class="tag">Unlocks {tag.replace(/^can:/, '').replace(/-/g, ' ')}</span>
                {/each}
                {#each eq.effects?.weatherProtection ?? [] as w (w)}
                  <span class="tag">{w} shelter</span>
                {/each}
                {#if sellOpt}
                  <button type="button" class="mini danger" disabled={busy || !sellOpt.enabled} onclick={() => runKey(sellOpt.key)}>
                    {sellOpt.label}
                  </button>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <p class="muted">
          No personal gear yet. Visit a gear &amp; electronics shop to pick up a laptop, camera, guitar, umbrella, or espresso maker.
        </p>
      {/if}
    </div>
  {:else if tab === 'home'}
    <div class="pane">
      {#if data.household}
        <div class="card" data-testid="household-summary">
          <div class="card-head">
            <strong>Shared Household · Harmony {data.household.harmony}%</strong>
            <span class="tag">Pool {money(data.household.poolBalance)} · Ch. {data.household.chapterCount}</span>
          </div>
          <div class="btn-wrap">
            <span class="tag">{data.household.members.length + 1} adults (18+)</span>
            {#if data.household.engagement}
              <span class="tag">
                {data.household.engagement.ceremonyKind}: {data.household.engagement.marriedDay !== undefined ? 'Celebrated' : 'Planned'}
              </span>
            {/if}
            {#if data.household.heirId}
              <span class="tag">Heir: {session.game?.world.characters[data.household.heirId]?.name ?? data.household.heirId}</span>
            {/if}
          </div>
          {#if data.household.chores.length}
            <div class="btn-wrap">
              {#each data.household.chores as ch (ch.npcId)}
                <span class="tag">{session.game?.world.characters[ch.npcId]?.name ?? ch.npcId}: {ch.task}</span>
              {/each}
            </div>
          {/if}
          <div class="biz-form" data-testid="household-controls">
            <input type="number" min="1" max="5000" bind:value={poolAmount} aria-label="Contribution amount" />
            <button type="button" class="mini" onclick={hhContribute}>Contribute to Pool</button>
            <button type="button" class="mini" onclick={hhRotateChores}>Rotate Chores</button>
            {#if data.adultHeirCandidates.length}
              <select bind:value={selectedHeirId} aria-label="Designate adult heir">
                {#each data.adultHeirCandidates as cand (cand.id)}
                  <option value={cand.id}>{cand.name} ({cand.age})</option>
                {/each}
              </select>
              <button type="button" class="mini" onclick={hhSetHeir}>Designate Adult Heir</button>
            {/if}
          </div>
        </div>
      {/if}
      {#if data.rumorDigest.length}
        <div class="card">
          <div class="card-head"><strong>Town Rumor Digest</strong></div>
          <div class="biz-summary">
            {#each data.rumorDigest as rm, idx (idx)}
              <small class="muted">• {rm.text}</small>
            {/each}
          </div>
        </div>
      {/if}
      {#if data.placedFurn.length}
        <div class="list-grid">
          {#each data.placedFurn as f, i (f.id + '-' + i)}
            {@const sellOpt = data.sellFurnOpts.get(f.id)}
            <div class="card">
              <div class="card-head">
                <div class="title-with-art">
                  <img
                    class="own-thumb"
                    src={f.design && session.game
                      ? designPicture(f.design, furnitureBookOf(session.game.content))
                      : resolveItemAsset({ id: f.id, label: f.name, category: 'Furniture', slot: f.slot }).url}
                    alt=""
                    loading="lazy"
                  />
                  <strong>{f.name.replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase())}</strong>
                </div>
                <span class="val">{f.slot === 'seat' ? 'seating' : f.slot}</span>
              </div>
              <div class="btn-wrap">
                {#if f.sleep && f.sleep > 1}<span class="tag">+{Math.round((f.sleep - 1) * 100)}% sleep</span>{/if}
                {#if f.tv && f.tv > 1}<span class="tag">+{Math.round((f.tv - 1) * 100)}% TV fun</span>{/if}
                {#if f.mealBonus && f.mealBonus > 1}<span class="tag">+{Math.round((f.mealBonus - 1) * 100)}% meals</span>{/if}
                {#if f.decor}<span class="tag">+{f.decor} cosy</span>{/if}
                {#if f.storage}<span class="tag">+{f.storage.capacity} {f.storage.kind}</span>{/if}
                {#if sellOpt}
                  <button type="button" class="mini danger" disabled={busy || !sellOpt.enabled} onclick={() => runKey(sellOpt.key)}>
                    {sellOpt.label}
                  </button>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <p class="muted">
          Bare walls at {data.homePlace?.name ?? 'home'} for now. Visit a furniture shop to upgrade your bed, desk, kitchen, or decor.
        </p>
      {/if}
      {#if data.invFurn.length}
        <div class="card">
          <div class="card-head"><strong>Waiting to set up</strong></div>
          <div class="btn-wrap">
            {#each data.invFurn as f (f.id)}
              {@const setup = data.setupFurnOpts.get(f.id)}
              <button
                type="button"
                class="mini"
                disabled={busy || !setup?.enabled}
                title={setup?.reason ?? 'Go home to set this up.'}
                onclick={() => runKey(setup?.key)}
              >
                Set up {f.name}
              </button>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {:else if tab === 'businesses'}
    <div class="pane" data-testid="businesses-tab">
      <WorkshopPlantPanel />
      <RoleComposerPanel />
      {#if data.ownedBusinesses.length}
        {#each data.ownedBusinesses as biz (biz.id)}
          {@const lastRow = biz.ledger[biz.ledger.length - 1]}
          {@const net14 = biz.ledger.reduce((s, r) => s + r.netProfit, 0)}
          <div class="card">
            <div class="card-head">
              <strong>{biz.name}</strong>
              <span class="tag">{biz.era} · {biz.tenure} · {biz.open ? 'Open' : 'Closed'}</span>
            </div>
            <div class="btn-wrap">
              <button
                type="button"
                class="mini"
                class:on={biz.open}
                onclick={() => session.mutate((g) => setBusinessPolicy(g, biz.id, { open: !biz.open }))}
              >
                {biz.open ? 'Close doors' : 'Open doors'}
              </button>
              <button
                type="button"
                class="mini"
                onclick={() =>
                  session.mutate((g) => {
                    const r = workOwnerShift(g, biz.id, g.player.id);
                    note = r.ok ? `Worked owner shift (+${money(r.earned)}).` : (r.reason ?? 'Could not run shift.');
                  })}
              >
                Work owner shift
              </button>
              <span class="tag">Markup {biz.markup.toFixed(2)}×</span>
              <button type="button" class="mini" onclick={() => session.mutate((g) => setBusinessPolicy(g, biz.id, { markup: biz.markup - 0.05 }))}>
                −5%
              </button>
              <button type="button" class="mini" onclick={() => session.mutate((g) => setBusinessPolicy(g, biz.id, { markup: biz.markup + 0.05 }))}>
                +5%
              </button>
            </div>
            <div class="biz-summary">
              <span class="tag">Cumulative {money(biz.totalProfit)}</span>
              <span class="tag">14-day net {money(net14)}</span>
              {#if lastRow}
                <span class="tag">
                  Last day: Rev {money(lastRow.revenue)} · COGS {money(lastRow.cogs)} · Payroll {money(lastRow.payroll)}
                  {#if lastRow.rent > 0}· Rent {money(lastRow.rent)}{/if}
                  {#if lastRow.loanPayment > 0}· Loan {money(lastRow.loanPayment)}{/if}
                </span>
              {/if}
            </div>
            {#if biz.ledger.length}
              <div class="biz-ledger">
                <table aria-label="14-day P&amp;L ledger">
                  <thead>
                    <tr>
                      <th>Day</th>
                      <th>Rev</th>
                      <th>COGS</th>
                      <th>Pay</th>
                      <th>Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each biz.ledger.slice(-6).reverse() as row (row.day)}
                      <tr>
                        <td>D{row.day + 1}</td>
                        <td>{money(row.revenue)}</td>
                        <td>{money(row.cogs)}</td>
                        <td>{money(row.payroll)}</td>
                        <td>{money(row.netProfit)}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
            <div class="biz-sub">
              <strong>Staff Roster ({biz.staff.length})</strong>
              {#if biz.staff.length}
                <div class="btn-wrap">
                  {#each biz.staff as st (st.npcId)}
                    {@const nm = session.game?.world.characters[st.npcId]?.name ?? st.npcId}
                    <span class="tag">
                      {nm} · {st.role} ({st.shift}, {money(st.dailyWage)}/d)
                      <button
                        type="button"
                        class="mini"
                        onclick={() =>
                          session.mutate((g) =>
                            setBusinessPolicy(g, biz.id, { shiftAdjust: { npcId: st.npcId, shift: st.shift === 'day' ? 'evening' : 'day' } }),
                          )}
                      >
                        Shift
                      </button>
                      <button type="button" class="mini danger" onclick={() => session.mutate((g) => fireBusinessStaff(g, biz.id, st.npcId))}>
                        Dismiss
                      </button>
                    </span>
                  {/each}
                </div>
              {/if}
              {#if (data.hireCandidatesByBiz[biz.id] ?? []).length}
                {@const bDraft = readDraft(biz.id)}
                <div class="biz-form" data-testid={`biz-hire-${biz.id}`}>
                  <select value={bDraft.npcId} aria-label="Hire resident" onchange={(e) => patchDraft(biz.id, { npcId: e.currentTarget.value })}>
                    {#each (data.hireCandidatesByBiz[biz.id] ?? []).slice(0, 12) as c (c.id)}
                      <option value={c.id}>{c.name} ({c.age})</option>
                    {/each}
                  </select>
                  <select
                    value={bDraft.role}
                    aria-label="Staff role"
                    onchange={(e) => patchDraft(biz.id, { role: e.currentTarget.value as BusinessStaffRole })}
                  >
                    <option value="clerk">Clerk</option>
                    <option value="craftsman">Craftsman</option>
                    <option value="manager">Manager</option>
                    <option value="handler">Handler</option>
                  </select>
                  <select
                    value={bDraft.shift}
                    aria-label="Shift"
                    onchange={(e) => patchDraft(biz.id, { shift: e.currentTarget.value as BusinessShift })}
                  >
                    <option value="day">Day</option>
                    <option value="evening">Evening</option>
                  </select>
                  <input
                    type="number"
                    min="10"
                    max="200"
                    value={bDraft.wage}
                    aria-label="Daily wage"
                    oninput={(e) => patchDraft(biz.id, { wage: Number(e.currentTarget.value) || 26 })}
                  />
                  <button type="button" class="mini" onclick={() => bizHire(biz.id)}>Hire</button>
                </div>
              {/if}
            </div>
            <div class="biz-sub">
              <strong>Supply Contracts ({biz.contracts.length})</strong>
              {#if biz.contracts.length}
                <div class="btn-wrap">
                  {#each biz.contracts as ct (ct.id)}
                    <span class="tag">
                      {ct.itemId} ×{ct.qtyPerDay}/d ({ct.active ? 'Active' : 'Paused'})
                      <button
                        type="button"
                        class="mini"
                        onclick={() => session.mutate((g) => setBusinessPolicy(g, biz.id, { toggleContractId: ct.id }))}
                      >
                        {ct.active ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        class="mini danger"
                        onclick={() => session.mutate((g) => setBusinessPolicy(g, biz.id, { removeContractId: ct.id }))}
                      >
                        ×
                      </button>
                    </span>
                  {/each}
                </div>
              {/if}
              {#if data.supplyOpts.length}
                {@const bDraft = readDraft(biz.id)}
                {@const activeFac = data.supplyOpts.find((f) => f.facilityId === bDraft.facId) ?? data.supplyOpts[0]}
                <div class="biz-form" data-testid={`biz-contract-${biz.id}`}>
                  <select
                    value={bDraft.facId}
                    aria-label="Source facility"
                    onchange={(e) => {
                      const facId = e.currentTarget.value;
                      const nf = data.supplyOpts.find((f) => f.facilityId === facId);
                      patchDraft(biz.id, { facId, itemId: nf?.items[0]?.id ?? '' });
                    }}
                  >
                    {#each data.supplyOpts as f (f.facilityId)}
                      <option value={f.facilityId}>{f.facilityName}</option>
                    {/each}
                  </select>
                  <select value={bDraft.itemId} aria-label="Contract item" onchange={(e) => patchDraft(biz.id, { itemId: e.currentTarget.value })}>
                    {#each activeFac?.items ?? [] as it (it.id)}
                      <option value={it.id}>{it.label}</option>
                    {/each}
                  </select>
                  <button type="button" class="mini" onclick={() => bizAddContract(biz.id)}>Add contract</button>
                </div>
              {/if}
            </div>
          </div>
        {/each}
      {:else}
        <p class="muted">You do not own or lease any businesses yet. Pick an era-matched listing below to start earning.</p>
      {/if}

      {#if data.businessListings.length}
        <div class="card">
          <div class="card-head">
            <strong>Available Listings ({data.businessListings.length})</strong>
            {#if data.loanOffer}<span class="tag">Loan offer: {money(data.loanOffer.principal)} @ {Math.round(data.loanOffer.rate * 100)}%</span>{/if}
          </div>
          <div class="list-grid">
            {#each data.businessListings as lst (lst.id)}
              <div class="card">
                <div class="card-head">
                  <strong>{lst.name}</strong>
                  <span class="tag">{lst.era} · {lst.kind}</span>
                </div>
                <div class="btn-wrap">
                  <button type="button" class="mini" onclick={() => bizAcquire(lst.id, 'leased')}>Lease {money(lst.leaseDaily)}/d</button>
                  <button type="button" class="mini" onclick={() => bizAcquire(lst.id, 'owned')}>Buy {money(lst.buyPrice)}</button>
                  {#if data.loanOffer}
                    <button type="button" class="mini" onclick={() => bizAcquire(lst.id, 'owned', true)}>Finance w/ Loan</button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {:else}
    <div class="pane">
      {#if data.ownedVehicles.length}
        <div class="list-grid">
          {#each data.ownedVehicles as v (v.uid)}
            <div class="card">
              <div class="card-head">
                <div class="title-with-art">
                  <img
                    class="own-thumb"
                    src={resolveItemAsset({ id: v.kind, label: v.def?.label ?? v.kind, category: 'Vehicles' }).url}
                    alt=""
                    loading="lazy"
                  />
                  <strong>{v.def?.label ?? v.kind}</strong>
                </div>
                <span class="val">{v.where}</span>
              </div>
              <div class="btn-wrap">
                {#if v.def?.speedKmh}<span class="tag">{v.def.speedKmh} km/h</span>{/if}
                {#if v.def?.cargo}<span class="tag">{v.def.cargo.capacity} {v.def.cargo.maxSize} cargo</span>{/if}
                {#if v.def?.rainProtected}<span class="tag">Rain shelter</span>{/if}
                {#if v.def?.price}<span class="tag">Value {money(v.def.price)}</span>{/if}
                {#if v.sellOpt}
                  <button
                    type="button"
                    class="mini danger"
                    disabled={busy || !v.sellOpt.enabled}
                    title={v.sellOpt.reason}
                    onclick={() => runKey(v.sellOpt?.key)}
                  >
                    {v.sellOpt.label}
                  </button>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <p class="muted">On foot for now. Visit a bike shop or used car dealer to pick up wheels.</p>
      {/if}
      <p class="muted">{data.hasLicence ? 'Driving licence on file.' : 'No driving licence yet (Driving School unlocks cars & mopeds).'}</p>
      <StructuresFleetPanel />
    </div>
  {/if}
</section>
{#if lookStudioOpen}
  {#if LookStudioComp}
    <LookStudioComp onClose={() => (lookStudioOpen = false)} />
  {:else}
    <p role="status">Loading Look Studio…</p>
  {/if}
{/if}

<style>
  .ownership {
    margin: 0.9rem 0;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.7rem;
    display: grid;
    gap: 0.65rem;
  }
  .own-tabs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(5.2rem, 1fr));
    gap: 0.3rem;
  }
  .biz-summary,
  .biz-sub {
    display: grid;
    gap: 0.3rem;
    margin-top: 0.35rem;
  }
  .biz-ledger table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--t-xs);
    margin-top: 0.25rem;
  }
  .biz-ledger th,
  .biz-ledger td {
    text-align: left;
    padding: 0.15rem 0.3rem;
    border-bottom: 1px solid var(--line);
  }
  .biz-form {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    align-items: center;
  }
  .biz-form select,
  .biz-form input {
    min-height: 1.9rem;
    padding: 0.15rem 0.35rem;
    background: var(--asphalt);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    font: inherit;
    font-size: var(--t-xs);
  }
  .own-tabs button {
    min-height: 2.2rem;
    padding: 0.25rem 0.35rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .own-tabs button[aria-selected='true'] {
    background: var(--sodium);
    border-color: var(--sodium);
    color: #1c2029;
  }
  .pane {
    display: grid;
    gap: 0.55rem;
  }
  .slot-grid,
  .list-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.45rem;
  }
  .card {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.55rem 0.65rem;
    display: grid;
    gap: 0.35rem;
  }
  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
  }
  .title-with-art {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }
  .own-thumb {
    width: 2.15rem;
    height: 2.15rem;
    border-radius: 6px;
    object-fit: cover;
    flex-shrink: 0;
    border: 1px solid var(--line);
  }
  .meter-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
    gap: 0.55rem;
  }
  .meter-box {
    display: grid;
    gap: 0.25rem;
  }
  .carry-summary progress,
  .card progress {
    width: 100%;
    height: 0.42rem;
    accent-color: var(--sodium);
  }
  .load-pill {
    font-size: var(--t-xs);
    font-weight: 700;
    padding: 0.1rem 0.5rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--good);
  }
  .load-pill.moderate {
    color: var(--sodium);
  }
  .load-pill.heavy,
  .load-pill.overloaded {
    color: var(--bad, #e07a6a);
    border-color: var(--bad, #e07a6a);
  }
  .warn-tag {
    color: var(--bad, #e07a6a);
    border-color: var(--bad, #e07a6a);
  }
  .sub-section {
    margin: 0.35rem 0 0;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .card-head strong {
    font-size: var(--t-sm);
  }
  .val {
    font-size: var(--t-xs);
    color: var(--sodium);
    text-transform: capitalize;
  }
  .desc {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.35;
  }
  .btn-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    align-items: center;
  }
  .mini {
    min-height: 1.9rem;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .mini.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
  }
  .mini.danger {
    color: #f3b5b0;
  }
  .mini:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .tag {
    font-size: 0.7rem;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--muted);
  }
  .save-outfit {
    display: flex;
    gap: 0.4rem;
  }
  .save-outfit input {
    flex: 1;
    min-height: 2.1rem;
    padding: 0.2rem 0.55rem;
    background: var(--asphalt);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    font: inherit;
    font-size: var(--t-xs);
  }
  .note {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--sodium);
  }
  .muted {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  @media (max-width: 640px) {
    .own-tabs {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .list-grid,
    .meter-grid {
      grid-template-columns: 1fr;
    }
  }
  @media (max-height: 460px) {
    .own-tabs {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .list-grid,
    .meter-grid {
      gap: 0.4rem;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
