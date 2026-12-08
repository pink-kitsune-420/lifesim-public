<script lang="ts">
  import { untrack } from 'svelte';
  import type { ActionOption, LocalItem, RenderedPanel, RoomDef, RoomSpotDef } from '@lifesim/engine';
  import {
    currentRoomOf,
    currentSpotOf,
    enterSpot,
    postureLabel,
    roomIdForOption,
    roomsOfPlace,
    spotIdForOption,
    spotsOfRoom,
    type ResolvedLauncher,
  } from '@lifesim/bundled';
  import {
    categoryIcon,
    categoryReadyMeta,
    launcherIcon,
    launchersForView,
    openLauncher,
    splitLocalCategories,
    toolSubtitle,
  } from '../lib/navigation';
  import type { ActionView } from '../lib/shortcuts';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import ActivityChoices from './ActivityChoices.svelte';
  import OptionRow from './OptionRow.svelte';
  import SlotPanel from './SlotPanel.svelte';

  let { view }: { view: ActionView } = $props();

  let tab = $state<'here' | 'go' | 'tools'>('here');
  let query = $state('');

  const place = $derived.by(() => {
    session.version;
    return session.game!.place(session.game!.player.location);
  });
  const placeName = $derived(place.name);
  const placeId = $derived(place.id);
  const rooms = $derived(roomsOfPlace(place));
  const activeRoom = $derived.by(() => {
    session.version;
    return rooms.length > 1 ? currentRoomOf(session.game!, place.id) : undefined;
  });
  const activeSpot = $derived.by(() => {
    session.version;
    return rooms.length > 1 ? currentSpotOf(session.game!, place.id) : undefined;
  });
  const activeRoomSpots = $derived(activeRoom ? spotsOfRoom(activeRoom) : []);

  let lastPlace = untrack(() => placeId);
  $effect(() => {
    if (placeId !== lastPlace) {
      lastPlace = placeId;
      query = '';
      toggledRooms = {};
      otherRoomsOpen = false;
      alsoInRoomOpen = null;
    }
  });

  const searchResult = $derived(query.trim() ? view.search(query) : null);

  // Track expanded categories, rooms & subgroups so collapsed <details> never mount hidden buttons.
  let toggledCats = $state<Record<string, boolean>>({});
  let toggledSubs = $state<Record<string, boolean>>({});
  let toggledRooms = $state<Record<string, boolean>>({});
  let otherRoomsOpen = $state(false);
  let alsoInRoomOpen = $state<boolean | null>(null);
  let notYetOpen = $state(false);
  let toggledDistricts = $state<Record<string, boolean>>({});
  let toggledOtherWays = $state<Record<string, boolean>>({});

  function goToSpot(roomId: string, spotId?: string) {
    session.mutate((g) => {
      enterSpot(g, g.player.location, roomId, spotId);
    });
  }

  const catSplit = $derived.by(() => {
    session.version;
    return splitLocalCategories(session.game!, view);
  });
  const venueCategories = $derived(catSplit.main);
  const utilityCategories = $derived(catSplit.utility);

  const railLaunchers = $derived.by(() => {
    session.version;
    return launchersForView(session.game!, view, 'rail', { room: activeRoom ?? null, spot: activeSpot ?? null });
  });

  const autoOpenCategories = $derived.by(() => {
    const open = new Set<string>();
    for (const cat of venueCategories) {
      if (cat.enabledCount === 0 || cat.label === 'Games') continue;
      open.add(cat.label);
      break;
    }
    return open;
  });

  const isCatOpen = (label: string) => (label in toggledCats ? toggledCats[label]! : autoOpenCategories.has(label));
  const isSubOpen = (key: string, fallback: boolean) => (key in toggledSubs ? toggledSubs[key]! : fallback);
  const isDistOpen = (label: string, idx: number) => (label in toggledDistricts ? toggledDistricts[label]! : idx === 0);
  const isRoomOpen = (roomId: string) => !!toggledRooms[roomId];

  interface RoomBucket {
    room: RoomDef;
    launchers: ResolvedLauncher[];
    items: LocalItem[];
    blocked: ActionOption[];
    panels: RenderedPanel[];
    enabledCount: number;
    totalCount: number;
  }

  function triggerLauncher(launcher: ResolvedLauncher, fromEl?: HTMLElement | null, walkRoomId?: string) {
    if (walkRoomId && launcher.id === 'core.kitchen') goToSpot(walkRoomId, 'stove');
    openLauncher(launcher, fromEl);
  }

  const roomTree = $derived.by(() => {
    if (!activeRoom || rooms.length < 2) return null;
    const buckets = new Map<string, RoomBucket>();
    for (const r of rooms) {
      buckets.set(r.id, { room: r, launchers: [], items: [], blocked: [], panels: [], enabledCount: 0, totalCount: 0 });
    }
    const findRoom = (...tags: string[]) =>
      rooms.find((r) => tags.some((t) => r.id === t || r.kind === t || r.tags?.includes(t)))?.id ?? rooms[0]!.id;

    for (const launcher of railLaunchers.venue) {
      if (launcher.id === 'core.kitchen') {
        buckets.get(findRoom('kitchen', 'cook'))?.launchers.push(launcher);
      } else if (launcher.id === 'core.shop') {
        buckets.get(findRoom('aisles', 'floor', 'showroom', 'counter', 'shop'))?.launchers.push(launcher);
      } else if (launcher.id === 'core.games') {
        buckets.get(findRoom('games', 'living', 'lounge'))?.launchers.push(launcher);
      } else if (launcher.id === 'core.train') {
        const isVenueGym = place.kind === 'dojo' || place.kind === 'gym' || place.tags.includes('dojo') || place.tags.includes('gym');
        if (isVenueGym) {
          for (const r of rooms) {
            if (r.kind !== 'locker') buckets.get(r.id)?.launchers.push(launcher);
          }
        } else {
          buckets.get(findRoom('living', 'cottage', 'lounge'))?.launchers.push(launcher);
        }
      } else {
        // Contextual/mod launchers (e.g. Health & Clinic or third-party mod launchers) attach to the active room.
        buckets.get(activeRoom.id)?.launchers.push(launcher);
      }
    }

    const anywhereItems: LocalItem[] = [];
    const anywhereBlocked: ActionOption[] = [];
    const anywherePanels: RenderedPanel[] = [];
    const seenKeys = new Set<string>();

    const pushItem = (targetId: string | null, item: LocalItem) => {
      const k = item.kind === 'option' ? `opt:${item.option.key}` : `act:${item.activity.id}`;
      if (seenKeys.has(k)) return;
      seenKeys.add(k);
      if (targetId && buckets.has(targetId)) buckets.get(targetId)!.items.push(item);
      else anywhereItems.push(item);
    };

    const pushBlocked = (targetId: string | null, b: ActionOption) => {
      const k = `blk:${b.key}`;
      if (seenKeys.has(k)) return;
      seenKeys.add(k);
      if (targetId && buckets.has(targetId)) buckets.get(targetId)!.blocked.push(b);
      else anywhereBlocked.push(b);
    };

    const classifyItem = (catLabel: string, item: LocalItem): string | null => {
      if (item.kind === 'option') {
        return roomIdForOption(place, {
          actionId: item.option.actionId,
          category: item.option.category || catLabel,
          label: item.label || item.option.label,
        });
      }
      return roomIdForOption(place, {
        actionId: item.activity.id,
        category: item.activity.menuCategory ?? catLabel,
        label: item.activity.label,
      });
    };

    for (const cat of venueCategories) {
      for (const item of cat.items) pushItem(classifyItem(cat.label, item), item);
      for (const grp of cat.groups) {
        for (const item of grp.items) pushItem(classifyItem(cat.label, item), item);
        for (const b of grp.blocked)
          pushBlocked(roomIdForOption(place, { actionId: b.actionId, category: b.category || cat.label, label: b.label }), b);
      }
      for (const b of cat.blocked)
        pushBlocked(roomIdForOption(place, { actionId: b.actionId, category: b.category || cat.label, label: b.label }), b);
      for (const p of cat.panels) {
        const cl = cat.label.toLowerCase();
        if (cl === 'home') buckets.get(findRoom('living', 'cottage', 'lounge'))!.panels.push(p);
        else if (cl === 'shop') buckets.get(findRoom('aisles', 'floor', 'showroom', 'counter', 'shop'))!.panels.push(p);
        else if (cl === 'games') buckets.get(findRoom('games', 'living', 'lounge'))!.panels.push(p);
        else anywherePanels.push(p);
      }
    }

    for (const b of buckets.values()) {
      b.enabledCount = b.items.length + b.launchers.length;
      b.totalCount = b.enabledCount + b.blocked.length + b.panels.length;
    }

    const active = buckets.get(activeRoom.id) ?? buckets.get(rooms[0]!.id)!;
    const others = rooms.filter((r) => r.id !== active.room.id).map((r) => buckets.get(r.id)!);

    // Split active room actions into "Right here" (at current seat/spot) vs "Also in {room}" (other spots in same room)
    const spotById = new Map<string, RoomSpotDef>(spotsOfRoom(active.room).map((s) => [s.id, s]));
    const curSpotId = activeSpot?.id;

    const launcherMatchesSpot = (launcher: ResolvedLauncher): boolean => {
      if (!curSpotId) return true;
      if (launcher.id === 'core.kitchen') return curSpotId === 'stove' || curSpotId === 'sink' || !spotById.has('stove');
      if (launcher.id === 'core.shop') return curSpotId === 'shelves' || curSpotId === 'display' || curSpotId === 'front';
      if (launcher.id === 'core.games') return curSpotId === 'sofa' || curSpotId === 'booth' || curSpotId === 'armchair';
      return true;
    };

    const launcherSpotLabel = (launcher: ResolvedLauncher): string | undefined => {
      if (launcher.id === 'core.kitchen') return spotById.get('stove')?.name;
      if (launcher.id === 'core.shop') return spotById.get('shelves')?.name ?? spotById.get('front')?.name;
      if (launcher.id === 'core.games') return spotById.get('sofa')?.name ?? spotById.get('booth')?.name;
      return undefined;
    };

    const spotLaunchers: ResolvedLauncher[] = [];
    const roomOtherLaunchers: { launcher: ResolvedLauncher; spotName?: string }[] = [];
    for (const launcher of active.launchers) {
      if (launcherMatchesSpot(launcher)) spotLaunchers.push(launcher);
      else roomOtherLaunchers.push({ launcher, spotName: launcherSpotLabel(launcher) });
    }

    const spotItems: LocalItem[] = [];
    const roomOtherItems: { item: LocalItem; spotName?: string; spotId?: string }[] = [];
    for (const item of active.items) {
      const targetSpot =
        item.kind === 'option'
          ? spotIdForOption(place, active.room.id, {
              actionId: item.option.actionId,
              category: item.option.category,
              label: item.label || item.option.label,
            })
          : spotIdForOption(place, active.room.id, {
              actionId: item.activity.id,
              category: item.activity.menuCategory ?? '',
              label: item.activity.label,
            });
      if (!curSpotId || !targetSpot || targetSpot === curSpotId) {
        spotItems.push(item);
      } else {
        roomOtherItems.push({ item, spotId: targetSpot, spotName: spotById.get(targetSpot)?.name });
      }
    }

    return {
      active,
      spotLaunchers,
      roomOtherLaunchers,
      spotItems,
      roomOtherItems,
      others,
      anywhereItems,
      anywhereBlocked,
      anywherePanels,
    };
  });
</script>

<div class="actions-rail">
  <div class="rail-toolbar">
    <div class="tabs" role="tablist" aria-label="Action views">
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'here' && !query.trim()}
        onclick={() => {
          tab = 'here';
          query = '';
        }}
      >
        Here
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'go' && !query.trim()}
        onclick={() => {
          tab = 'go';
          query = '';
        }}
      >
        Go
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'tools' && !query.trim()}
        onclick={() => {
          tab = 'tools';
          query = '';
        }}
      >
        Tools
      </button>
    </div>
    <div class="filter-wrap">
      <input
        type="search"
        class="filter"
        aria-label="Filter actions"
        placeholder="Search actions or places…"
        bind:value={query}
        autocomplete="off"
        maxlength="100"
      />
      {#if query}
        <button type="button" class="clear-filter" aria-label="Clear filter" onclick={() => (query = '')}>×</button>
      {/if}
    </div>
  </div>

  <div class="rail-content scroll">
    {#if searchResult}
      <div class="group-list">
        {#if searchResult.options.length}
          <ul class="opt-list">
            {#each searchResult.options.slice(0, 12) as f (f.leaf.option.key)}
              <li>
                <OptionRow
                  option={f.leaf.option}
                  label={f.leaf.label}
                  note={[...(f.trail[0] === 'Do' ? f.trail.slice(1) : f.trail), f.leaf.note ?? f.leaf.option.note].filter(Boolean).join(' · ')}
                  pinning={false}
                />
              </li>
            {/each}
          </ul>
          {#if searchResult.options.length > 12}
            <button type="button" class="more-link" onclick={(e) => ui.open('act', e.currentTarget)}>
              See all {searchResult.options.length} matches in All actions ›
            </button>
          {/if}
        {/if}
        {#if searchResult.activities.length}
          <ActivityChoices choices={searchResult.activities} place={placeName} showArt={false} />
        {/if}
        {#if searchResult.sections.length}
          <div class="hub-jumps">
            {#each searchResult.sections as sec (sec.id)}
              <button type="button" class="hub-jump" onclick={(e) => ui.openPause(sec.id, e.currentTarget)}>
                <strong>{sec.label}</strong>
                {#if sec.summary}<small>{sec.summary}</small>{/if}
                <span aria-hidden="true">›</span>
              </button>
            {/each}
          </div>
        {/if}
        {#if !searchResult.options.length && !searchResult.activities.length && !searchResult.sections.length}
          <p class="empty">Nothing matches “{query.trim()}”.</p>
        {/if}
      </div>
    {:else if tab === 'here'}
      <div class="group-list">
        {#if view.urgent.length}
          <section class="cat urgent-box" aria-label="Needs attention">
            <h3 class="cat-title urgent">Needs attention</h3>
            <ul class="opt-list">
              {#each view.urgent as opt (opt.key)}
                <li><OptionRow option={opt} note={opt.note ?? ''} pinning={false} /></li>
              {/each}
            </ul>
          </section>
        {/if}

        {#if roomTree}
          <!-- Strict Room + Spot Focus Action Tree for multi-room interiors -->
          <div class="room-tree" aria-label="Room actions tree">
            <section class="active-room-card" aria-label="Actions in {roomTree.active.room.name}">
              <header class="active-room-head">
                <div class="active-room-title-row">
                  <strong class="active-room-name">{roomTree.active.room.name}</strong>
                  {#if activeSpot}
                    <span class="spot-posture-pill">{postureLabel(activeSpot.posture)} · {activeSpot.name}</span>
                  {/if}
                  <span class="cat-count">
                    {roomTree.active.enabledCount}{roomTree.active.blocked.length ? ` · ${roomTree.active.blocked.length} locked` : ''}
                  </span>
                </div>
              </header>

              {#if activeRoomSpots.length > 1}
                <div class="spot-strip" role="group" aria-label="Seats and spots in {roomTree.active.room.name}">
                  {#each activeRoomSpots as sp (sp.id)}
                    <button
                      type="button"
                      class="spot-chip"
                      class:active={activeSpot?.id === sp.id}
                      aria-pressed={activeSpot?.id === sp.id}
                      onclick={() => goToSpot(roomTree.active.room.id, sp.id)}
                    >
                      {sp.name}
                    </button>
                  {/each}
                </div>
              {/if}

              {#if roomTree.spotLaunchers.length || roomTree.spotItems.length}
                {#if activeSpot && (roomTree.roomOtherLaunchers.length || roomTree.roomOtherItems.length)}
                  <div class="spot-group-label">Right here · {activeSpot.name}</div>
                {/if}
                {#each roomTree.spotLaunchers as launcher (launcher.id)}
                  <button
                    type="button"
                    class="game-launcher-cta"
                    class:warn-cta={launcher.tone === 'warn'}
                    onclick={(e) => triggerLauncher(launcher, e.currentTarget)}
                  >
                    <span class="cta-text">
                      <strong>
                        <span class="cta-ico" aria-hidden="true">{launcherIcon(launcher.id)}</span>
                        {launcher.label}{#if launcher.badge}
                          <span class="cta-badge">{launcher.badge}</span>{/if}
                      </strong>
                      {#if launcher.subtitle}<small>{launcher.subtitle}</small>{/if}
                    </span>
                    <span class="cta-chev" aria-hidden="true">›</span>
                  </button>
                {/each}

                {#if roomTree.spotItems.length}
                  <ul class="opt-list">
                    {#each roomTree.spotItems as item (item.kind === 'option' ? item.option.key : 'act:' + item.activity.id)}
                      <li>
                        {#if item.kind === 'option'}
                          <OptionRow option={item.option} label={item.label} note={item.note ?? ''} pinning={false} />
                        {:else}
                          <ActivityChoices choices={[item.activity]} place={placeName} showArt={false} />
                        {/if}
                      </li>
                    {/each}
                  </ul>
                {/if}
              {/if}

              {#if roomTree.roomOtherLaunchers.length || roomTree.roomOtherItems.length}
                {@const showAlso = alsoInRoomOpen ?? roomTree.spotLaunchers.length + roomTree.spotItems.length <= 2}
                <details
                  class="room-also-fold"
                  open={showAlso}
                  ontoggle={(e) => {
                    alsoInRoomOpen = (e.currentTarget as HTMLDetailsElement).open;
                  }}
                >
                  <summary class="spot-group-label muted also-summary">
                    <span>Also in {roomTree.active.room.name}</span>
                    <span class="cat-count">{roomTree.roomOtherLaunchers.length + roomTree.roomOtherItems.length}</span>
                  </summary>
                  {#if showAlso}
                    <div class="also-body">
                      {#each roomTree.roomOtherLaunchers as entry (entry.launcher.id)}
                        <button
                          type="button"
                          class="game-launcher-cta compact-cta"
                          class:warn-cta={entry.launcher.tone === 'warn'}
                          onclick={(e) => triggerLauncher(entry.launcher, e.currentTarget, roomTree.active.room.id)}
                        >
                          <span class="cta-text">
                            <strong>{entry.launcher.label}</strong>
                            <small>{[entry.spotName ? `At ${entry.spotName}` : '', entry.launcher.subtitle ?? ''].filter(Boolean).join(' · ')}</small>
                          </span>
                          <span class="cta-chev" aria-hidden="true">›</span>
                        </button>
                      {/each}
                      {#if roomTree.roomOtherItems.length}
                        <ul class="opt-list">
                          {#each roomTree.roomOtherItems as entry (entry.item.kind === 'option' ? entry.item.option.key : 'act:' + entry.item.activity.id)}
                            <li>
                              {#if entry.item.kind === 'option'}
                                <OptionRow
                                  option={entry.item.option}
                                  label={entry.item.label}
                                  note={[entry.spotName ? `at ${entry.spotName}` : '', entry.item.note ?? ''].filter(Boolean).join(' · ')}
                                  pinning={false}
                                />
                              {:else}
                                <ActivityChoices choices={[entry.item.activity]} place={placeName} showArt={false} />
                              {/if}
                            </li>
                          {/each}
                        </ul>
                      {/if}
                    </div>
                  {/if}
                </details>
              {/if}

              {#each roomTree.active.panels as panel (panel.id)}
                <div class="cat-panel"><SlotPanel {panel} showTitle={false} /></div>
              {/each}

              {#if roomTree.active.blocked.length}
                <ul class="opt-list blocked-list">
                  {#each roomTree.active.blocked as b (b.key)}
                    <li><OptionRow option={b} pinning={false} /></li>
                  {/each}
                </ul>
              {/if}

              {#if roomTree.active.totalCount === 0}
                <p class="room-quiet-note">Quiet spot — relax, talk with anyone here, or walk to another room on the 2D map.</p>
              {/if}
            </section>

            {#if roomTree.others.length}
              <details class="cat other-rooms-footer" bind:open={otherRoomsOpen}>
                <summary class="cat-summary">
                  <span class="cat-name">Walk to another room</span>
                  <span class="cat-count">{roomTree.others.length} rooms</span>
                </summary>
                {#if otherRoomsOpen}
                  <div class="tree-trunk">
                    {#each roomTree.others as bucket (bucket.room.id)}
                      {#if bucket.totalCount > 0}
                        {@const rOpen = isRoomOpen(bucket.room.id)}
                        <details
                          class="tree-branch"
                          open={rOpen}
                          ontoggle={(e) => {
                            toggledRooms[bucket.room.id] = (e.currentTarget as HTMLDetailsElement).open;
                          }}
                        >
                          <summary class="tree-branch-summary">
                            <span class="branch-name">{bucket.room.name}</span>
                            <span class="cat-count">
                              {bucket.enabledCount}{bucket.blocked.length ? ` · ${bucket.blocked.length} locked` : ''}
                            </span>
                            <button
                              type="button"
                              class="room-go-btn"
                              aria-label="Enter {bucket.room.name}"
                              title="Walk to {bucket.room.name}"
                              onclick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                goToSpot(bucket.room.id);
                                otherRoomsOpen = false;
                              }}
                            >
                              Walk
                            </button>
                          </summary>
                          {#if rOpen}
                            <div class="tree-branch-body">
                              {#each bucket.launchers as launcher (launcher.id)}
                                <button
                                  type="button"
                                  class="game-launcher-cta compact-cta"
                                  class:warn-cta={launcher.tone === 'warn'}
                                  onclick={(e) => triggerLauncher(launcher, e.currentTarget, bucket.room.id)}
                                >
                                  <span class="cta-text">
                                    <strong>{launcher.label}</strong>
                                    {#if launcher.subtitle}<small>{launcher.subtitle}</small>{/if}
                                  </span>
                                  <span class="cta-chev" aria-hidden="true">›</span>
                                </button>
                              {/each}
                              {#if bucket.items.length}
                                <ul class="opt-list">
                                  {#each bucket.items as item (item.kind === 'option' ? item.option.key : 'act:' + item.activity.id)}
                                    <li>
                                      {#if item.kind === 'option'}
                                        <OptionRow option={item.option} label={item.label} note={item.note ?? ''} pinning={false} />
                                      {:else}
                                        <ActivityChoices choices={[item.activity]} place={placeName} showArt={false} />
                                      {/if}
                                    </li>
                                  {/each}
                                </ul>
                              {/if}
                              {#each bucket.panels as panel (panel.id)}
                                <div class="cat-panel"><SlotPanel {panel} showTitle={false} /></div>
                              {/each}
                              {#if bucket.blocked.length}
                                <ul class="opt-list blocked-list">
                                  {#each bucket.blocked as b (b.key)}
                                    <li><OptionRow option={b} pinning={false} /></li>
                                  {/each}
                                </ul>
                              {/if}
                            </div>
                          {/if}
                        </details>
                      {:else}
                        <div class="tree-leaf-quiet">
                          <span class="branch-name">{bucket.room.name}</span>
                          <span class="cat-count">Quiet</span>
                          <button
                            type="button"
                            class="room-go-btn"
                            aria-label="Enter {bucket.room.name}"
                            title="Walk to {bucket.room.name}"
                            onclick={() => {
                              goToSpot(bucket.room.id);
                              otherRoomsOpen = false;
                            }}
                          >
                            Walk
                          </button>
                        </div>
                      {/if}
                    {/each}
                  </div>
                {/if}
              </details>
            {/if}

            {#if roomTree.anywhereItems.length || roomTree.anywhereBlocked.length || roomTree.anywherePanels.length}
              {@const anyOpen = isCatOpen('Anywhere')}
              <details
                class="cat"
                open={anyOpen}
                ontoggle={(e) => {
                  toggledCats['Anywhere'] = (e.currentTarget as HTMLDetailsElement).open;
                }}
              >
                <summary class="cat-summary">
                  <span class="cat-name">Anywhere here</span>
                  <span class="cat-count">
                    {roomTree.anywhereItems.length}{roomTree.anywhereBlocked.length ? ` · ${roomTree.anywhereBlocked.length} locked` : ''}
                  </span>
                </summary>
                {#if anyOpen}
                  <div class="cat-body">
                    {#if roomTree.anywhereItems.length}
                      <ul class="opt-list">
                        {#each roomTree.anywhereItems as item (item.kind === 'option' ? item.option.key : 'act:' + item.activity.id)}
                          <li>
                            {#if item.kind === 'option'}
                              <OptionRow option={item.option} label={item.label} note={item.note ?? ''} pinning={false} />
                            {:else}
                              <ActivityChoices choices={[item.activity]} place={placeName} showArt={false} />
                            {/if}
                          </li>
                        {/each}
                      </ul>
                    {/if}
                    {#if roomTree.anywhereBlocked.length}
                      <ul class="opt-list blocked-list">
                        {#each roomTree.anywhereBlocked as b (b.key)}
                          <li><OptionRow option={b} pinning={false} /></li>
                        {/each}
                      </ul>
                    {/if}
                    {#each roomTree.anywherePanels as panel (panel.id)}
                      <div class="cat-panel"><SlotPanel {panel} showTitle={false} /></div>
                    {/each}
                  </div>
                {/if}
              </details>
            {/if}
          </div>
        {:else}
          {#each railLaunchers.venue as launcher (launcher.id)}
            <button
              type="button"
              class="game-launcher-cta"
              class:warn-cta={launcher.tone === 'warn'}
              onclick={(e) => openLauncher(launcher, e.currentTarget)}
            >
              <span class="cta-text">
                <strong>
                  <span class="cta-ico" aria-hidden="true">{launcherIcon(launcher.id)}</span>
                  {launcher.label}{#if launcher.badge}
                    <span class="cta-badge">{launcher.badge}</span>{/if}
                </strong>
                {#if launcher.subtitle}<small>{launcher.subtitle}</small>{/if}
              </span>
              <span class="cta-chev" aria-hidden="true">›</span>
            </button>
          {/each}

          {#each venueCategories as cat (cat.label)}
            {#if cat.totalCount > 0 || cat.panels.length > 0}
              {@const catOpen = isCatOpen(cat.label)}
              {@const cMeta = categoryReadyMeta(session.game!, view, cat)}
              <details
                class="cat"
                open={catOpen}
                ontoggle={(e) => {
                  toggledCats[cat.label] = (e.currentTarget as HTMLDetailsElement).open;
                }}
              >
                <summary class="cat-summary">
                  <span class="cat-name"><span class="cta-ico" aria-hidden="true">{categoryIcon(cat.label)}</span> {cat.label}</span>
                  <span class="cat-count">{cMeta.text}{cat.blockedCount && !cMeta.allLocked ? ` · ${cat.blockedCount} locked` : ''}</span>
                </summary>
                {#if catOpen}
                  <div class="cat-body">
                    {#if cat.items.length}
                      <ul class="opt-list">
                        {#each cat.items as item (item.kind === 'option' ? item.option.key : 'act:' + item.activity.id)}
                          <li>
                            {#if item.kind === 'option'}
                              <OptionRow option={item.option} label={item.label} note={item.note ?? ''} pinning={false} />
                            {:else}
                              <ActivityChoices choices={[item.activity]} place={placeName} showArt={false} />
                            {/if}
                          </li>
                        {/each}
                      </ul>
                    {/if}

                    {#each cat.groups as group (group.label)}
                      {@const subKey = cat.label + '/' + group.label}
                      {@const subOpen = isSubOpen(subKey, cat.groups.length <= 3 && group.enabledCount > 0 && group.enabledCount <= 3)}
                      <details
                        class="subgroup"
                        open={subOpen}
                        ontoggle={(e) => {
                          toggledSubs[subKey] = (e.currentTarget as HTMLDetailsElement).open;
                        }}
                      >
                        <summary class="sub-summary">
                          <span>{group.label}</span>
                          <span class="cat-count">{group.enabledCount}</span>
                        </summary>
                        {#if subOpen}
                          <ul class="opt-list">
                            {#each group.items as item (item.kind === 'option' ? item.option.key : 'act:' + item.activity.id)}
                              <li>
                                {#if item.kind === 'option'}
                                  <OptionRow option={item.option} label={item.label} note={item.note ?? ''} pinning={false} />
                                {:else}
                                  <ActivityChoices choices={[item.activity]} place={placeName} showArt={false} />
                                {/if}
                              </li>
                            {/each}
                            {#each group.blocked as b (b.key)}
                              <li><OptionRow option={b} pinning={false} /></li>
                            {/each}
                          </ul>
                        {/if}
                      </details>
                    {/each}

                    {#if cat.blocked.length}
                      <ul class="opt-list blocked-list">
                        {#each cat.blocked as b (b.key)}
                          <li><OptionRow option={b} pinning={false} /></li>
                        {/each}
                      </ul>
                    {/if}

                    {#each cat.panels as panel (panel.id)}
                      <div class="cat-panel"><SlotPanel {panel} showTitle={false} /></div>
                    {/each}
                  </div>
                {/if}
              </details>
            {/if}
          {/each}
        {/if}

        {#if !view.localCategories.length && !view.notYet.length}
          <p class="empty">No local actions right now. Try <strong>Go</strong> to travel.</p>
        {/if}
      </div>
    {:else if tab === 'tools'}
      <div class="group-list">
        <section class="rail-tools-box top-tools" aria-label="Life menus">
          <div class="rail-tools-kicker">Life menus</div>
          <div class="rail-tools-grid">
            <button type="button" class="rail-tool-card" onclick={(e) => ui.open('health', e.currentTarget)}>
              <span class="rt-ico" aria-hidden="true">🩺</span>
              <span class="rt-copy">
                <strong>Health &amp; Mind</strong>
                <small>Vitals, meds &amp; identity</small>
              </span>
            </button>
            <button type="button" class="rail-tool-card" onclick={(e) => ui.openPause('director', e.currentTarget)}>
              <span class="rt-ico" aria-hidden="true">🎬</span>
              <span class="rt-copy">
                <strong>Story Director</strong>
                <small>Tone, scenes &amp; calendar</small>
              </span>
            </button>
            <button type="button" class="rail-tool-card" onclick={(e) => ui.openPause('me', e.currentTarget)}>
              <span class="rt-ico" aria-hidden="true">👤</span>
              <span class="rt-copy">
                <strong>Profile &amp; Skills</strong>
                <small>Stats, skills &amp; habits</small>
              </span>
            </button>
            <button type="button" class="rail-tool-card" onclick={(e) => ui.openPause('journal', e.currentTarget)}>
              <span class="rt-ico" aria-hidden="true">📖</span>
              <span class="rt-copy">
                <strong>Journal</strong>
                <small>Timeline &amp; events</small>
              </span>
            </button>
          </div>
        </section>

        {#if railLaunchers.placeTools.length}
          <section class="rail-tools-box" aria-label="Home and place tools">
            <div class="rail-tools-kicker">Place tools</div>
            <div class="rail-tools-grid">
              {#each railLaunchers.placeTools as tool (tool.id)}
                <button type="button" class="rail-tool-card" aria-label={tool.label} onclick={(e) => openLauncher(tool, e.currentTarget)}>
                  <span class="rt-ico" aria-hidden="true">{launcherIcon(tool.id)}</span>
                  <span class="rt-copy">
                    <strong>{tool.label.replace(/…$/, '')}</strong>
                    <small>{toolSubtitle(tool)}</small>
                  </span>
                </button>
              {/each}
            </div>
          </section>
        {/if}

        {#if utilityCategories.length}
          <div class="rail-divider" aria-hidden="true"><span>Phone &amp; time</span></div>
          {#each utilityCategories as cat (cat.label)}
            {#if cat.totalCount > 0 || cat.panels.length > 0}
              {@const catOpen = isCatOpen(cat.label)}
              <details
                class="cat utility-cat"
                open={catOpen}
                ontoggle={(e) => {
                  toggledCats[cat.label] = (e.currentTarget as HTMLDetailsElement).open;
                }}
              >
                <summary class="cat-summary">
                  <span class="cat-name"><span class="cta-ico" aria-hidden="true">{categoryIcon(cat.label)}</span> {cat.label}</span>
                  <span class="cat-count">{cat.enabledCount}{cat.blockedCount ? ` · ${cat.blockedCount} locked` : ''}</span>
                </summary>
                {#if catOpen}
                  <div class="cat-body">
                    {#if cat.items.length}
                      <ul class="opt-list">
                        {#each cat.items as item (item.kind === 'option' ? item.option.key : 'act:' + item.activity.id)}
                          <li>
                            {#if item.kind === 'option'}
                              <OptionRow option={item.option} label={item.label} note={item.note ?? ''} pinning={false} />
                            {:else}
                              <ActivityChoices choices={[item.activity]} place={placeName} showArt={false} />
                            {/if}
                          </li>
                        {/each}
                      </ul>
                    {/if}
                    {#each cat.groups as group (group.label)}
                      {@const subKey = cat.label + '/' + group.label}
                      {@const subOpen = isSubOpen(subKey, cat.groups.length <= 3 && group.enabledCount > 0 && group.enabledCount <= 3)}
                      <details
                        class="subgroup"
                        open={subOpen}
                        ontoggle={(e) => {
                          toggledSubs[subKey] = (e.currentTarget as HTMLDetailsElement).open;
                        }}
                      >
                        <summary class="sub-summary">
                          <span>{group.label}</span>
                          <span class="cat-count">{group.enabledCount}</span>
                        </summary>
                        {#if subOpen}
                          <ul class="opt-list">
                            {#each group.items as item (item.kind === 'option' ? item.option.key : 'act:' + item.activity.id)}
                              <li>
                                {#if item.kind === 'option'}
                                  <OptionRow option={item.option} label={item.label} note={item.note ?? ''} pinning={false} />
                                {:else}
                                  <ActivityChoices choices={[item.activity]} place={placeName} showArt={false} />
                                {/if}
                              </li>
                            {/each}
                            {#each group.blocked as b (b.key)}
                              <li><OptionRow option={b} pinning={false} /></li>
                            {/each}
                          </ul>
                        {/if}
                      </details>
                    {/each}
                    {#if cat.blocked.length}
                      <ul class="opt-list blocked-list">
                        {#each cat.blocked as b (b.key)}
                          <li><OptionRow option={b} pinning={false} /></li>
                        {/each}
                      </ul>
                    {/if}
                    {#each cat.panels as panel (panel.id)}
                      <div class="cat-panel"><SlotPanel {panel} showTitle={false} /></div>
                    {/each}
                  </div>
                {/if}
              </details>
            {/if}
          {/each}
        {/if}

        {#if view.notYet.length}
          <details class="cat not-yet" bind:open={notYetOpen}>
            <summary class="cat-summary">
              <span class="cat-name">Not yet</span>
              <span class="cat-count">{view.notYet.length}</span>
            </summary>
            {#if notYetOpen}
              <div class="cat-body">
                <ul class="opt-list">
                  {#each view.notYet as b (b.key)}
                    <li><OptionRow option={b} pinning={false} /></li>
                  {/each}
                </ul>
              </div>
            {/if}
          </details>
        {/if}
      </div>
    {:else}
      <div class="group-list">
        {#if view.nearbyPlaces.length}
          <section class="cat" aria-label="Nearby places">
            <h3 class="cat-title">Nearby</h3>
            <ul class="opt-list">
              {#each view.nearbyPlaces as dest (dest.option.key)}
                <li>
                  <OptionRow option={dest.option} label={dest.label} note={[dest.district, dest.note].filter(Boolean).join(' · ')} pinning={false} />
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        {#each view.districts as dist, idx (dist.label)}
          {@const dOpen = isDistOpen(dist.label, idx)}
          <details
            class="cat"
            open={dOpen}
            ontoggle={(e) => {
              toggledDistricts[dist.label] = (e.currentTarget as HTMLDetailsElement).open;
            }}
          >
            <summary class="cat-summary">
              <span class="cat-name">{dist.label}</span>
              <span class="cat-count">{dist.note ?? ''}</span>
            </summary>
            {#if dOpen}
              <div class="cat-body">
                <ul class="opt-list">
                  {#each dist.children as node (node.kind === 'leaf' ? node.option.key : node.label)}
                    {#if node.kind === 'leaf'}
                      <li><OptionRow option={node.option} label={node.label} note={node.note ?? ''} pinning={false} /></li>
                    {:else}
                      {@const owKey = dist.label + '/' + node.label}
                      {@const owOpen = !!toggledOtherWays[owKey]}
                      <li>
                        <details
                          class="subgroup"
                          open={owOpen}
                          ontoggle={(e) => {
                            toggledOtherWays[owKey] = (e.currentTarget as HTMLDetailsElement).open;
                          }}
                        >
                          <summary class="sub-summary"><span>{node.label}</span></summary>
                          {#if owOpen}
                            <ul class="opt-list">
                              {#each node.children as alt (alt.kind === 'leaf' ? alt.option.key : alt.label)}
                                {#if alt.kind === 'leaf'}
                                  <li><OptionRow option={alt.option} label={alt.label} note={alt.note ?? ''} pinning={false} /></li>
                                {/if}
                              {/each}
                            </ul>
                          {/if}
                        </details>
                      </li>
                    {/if}
                  {/each}
                </ul>
              </div>
            {/if}
          </details>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .actions-rail {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }
  .rail-toolbar {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.45rem 0.75rem;
    border-bottom: 1px solid var(--line);
  }
  .tabs {
    flex: none;
    display: flex;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 2px;
    gap: 2px;
  }
  .tabs button {
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: var(--t-xs);
    font-weight: 700;
    padding: 0.25rem 0.6rem;
    min-height: 1.85rem;
    border-radius: calc(var(--r-sm) - 2px);
  }
  .tabs button[aria-selected='true'] {
    background: var(--raised);
    color: var(--sodium);
  }
  .filter-wrap {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
  }
  .filter {
    width: 100%;
    min-width: 0;
    min-height: 2rem;
    padding: 0.2rem 1.75rem 0.2rem 0.6rem;
    font-size: var(--t-xs);
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    color: var(--paper);
  }
  .filter::-webkit-search-cancel-button {
    display: none;
  }
  .filter:focus {
    outline: none;
    border-color: var(--sodium);
  }
  .clear-filter {
    position: absolute;
    right: 0.2rem;
    top: 50%;
    transform: translateY(-50%);
    width: 1.5rem;
    height: 1.5rem;
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 1rem;
    line-height: 1;
  }
  .rail-content {
    flex: 1;
    min-height: 0;
    padding: 0.55rem 0.75rem 0.85rem;
  }
  .group-list {
    display: grid;
    gap: 0.5rem;
  }
  .game-launcher-cta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem;
    width: 100%;
    min-height: var(--btn-min-h, 2.2rem);
    text-align: left;
    padding: 0.34rem 0.56rem;
    border-radius: 9px;
    border: 1px solid var(--sodium);
    background: var(--raised);
    color: var(--paper);
    cursor: pointer;
  }
  .game-launcher-cta:hover {
    background: var(--sunken);
  }
  .cta-text strong {
    display: block;
    font-size: var(--t-sm);
    color: var(--paper);
  }
  .cta-text small {
    display: block;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .cta-chev {
    color: var(--sodium);
    font-size: 1.2rem;
    line-height: 1;
  }
  .rail-divider {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.35rem;
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
  }
  .rail-divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--line);
  }
  .cat {
    display: grid;
    gap: 0.3rem;
  }
  .urgent-box {
    padding: 0.45rem;
    border: 1px solid var(--warn);
    border-radius: var(--r-md);
    background: rgb(232 176 74 / 0.08);
  }
  .cat-title {
    font-size: var(--t-xs);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
    margin: 0.1rem 0 0.2rem;
  }
  .cat-title.urgent {
    color: var(--warn);
  }
  .cat-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.35rem 0.25rem;
    cursor: pointer;
    list-style: none;
    border-bottom: 1px solid var(--line);
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--paper);
  }
  .cat-summary::-webkit-details-marker {
    display: none;
  }
  .cat-summary::before {
    content: '▸';
    color: var(--muted);
    margin-right: 0.35rem;
    display: inline-block;
    transition: transform 0.15s ease;
  }
  details[open] > .cat-summary::before {
    transform: rotate(90deg);
  }
  .cat-name {
    flex: 1;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .cat-count {
    font-weight: 600;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .cat-body {
    display: grid;
    gap: 0.35rem;
    padding-top: 0.35rem;
  }
  .subgroup {
    display: grid;
    gap: 0.25rem;
    padding-left: 0.5rem;
    border-left: 2px solid var(--line);
  }
  .sub-summary {
    display: flex;
    justify-content: space-between;
    align-items: center;
    cursor: pointer;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--muted);
    padding: 0.2rem 0;
  }
  .opt-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.22rem;
  }
  .opt-list li {
    display: flex;
    min-width: 0;
  }
  .blocked-list {
    opacity: 0.85;
  }
  .cat-panel {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .hub-jumps {
    display: grid;
    gap: 0.35rem;
    margin-top: 0.25rem;
  }
  .hub-jump {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    text-align: left;
    padding: 0.45rem 0.65rem;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    font-size: var(--t-xs);
  }
  .hub-jump:hover {
    border-color: var(--sodium);
  }
  .hub-jump small {
    flex: 1;
    color: var(--muted);
  }
  .more-link {
    background: transparent;
    border: 0;
    color: var(--sodium);
    font-size: var(--t-xs);
    font-weight: 700;
    text-align: left;
    padding: 0.25rem 0;
  }
  .empty {
    margin: 0.5rem 0;
    color: var(--muted);
    font-size: var(--t-xs);
  }
  /* ---- Room-focused Action Tree ---- */
  .room-tree {
    display: grid;
    gap: 0.55rem;
  }
  .active-room-card {
    display: grid;
    gap: 0.28rem;
    padding: 0.55rem 0.65rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    border-left: 3px solid var(--sodium);
    background: var(--raised);
  }
  .active-room-head {
    display: grid;
    gap: 0.25rem;
    padding-bottom: 0.3rem;
    border-bottom: 1px solid var(--line);
  }
  .active-room-title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.35rem;
  }
  .spot-posture-pill {
    font-size: 0.7rem;
    font-weight: 600;
    color: var(--paper);
    background: var(--sunken);
    border: 1px solid var(--sodium);
    border-radius: 999px;
    padding: 0.08rem 0.48rem;
  }
  .spot-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .spot-chip {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 999px;
    padding: 0.14rem 0.52rem;
    font-size: 0.69rem;
    font-weight: 600;
    cursor: pointer;
  }
  .spot-chip:hover {
    border-color: var(--sodium);
  }
  .spot-chip.active {
    background: var(--sodium);
    border-color: transparent;
    color: #171b24;
    font-weight: 700;
  }
  .spot-group-label {
    font-size: 0.66rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--sodium);
    margin-top: 0.15rem;
  }
  .spot-group-label.muted {
    color: var(--muted);
    margin-top: 0.3rem;
  }
  .room-also-fold {
    margin-top: 0.25rem;
    padding-top: 0.25rem;
    border-top: 1px solid color-mix(in srgb, var(--line) 75%, transparent);
  }
  .also-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    cursor: pointer;
    list-style: none;
    margin-top: 0;
    padding: 0.15rem 0;
  }
  .also-summary::-webkit-details-marker {
    display: none;
  }
  .also-summary::before {
    content: '▸';
    margin-right: 0.25rem;
    display: inline-block;
    transition: transform 0.14s ease;
  }
  .room-also-fold[open] > .also-summary::before {
    transform: rotate(90deg);
    color: var(--sodium);
  }
  .also-summary > span:first-child {
    flex: 1;
  }
  .also-body {
    display: grid;
    gap: 0.25rem;
    margin-top: 0.28rem;
  }
  .rail-tools-box.top-tools {
    border-top: 0;
    margin-top: 0;
    padding-top: 0;
  }
  .other-rooms-footer .tree-trunk {
    margin-top: 0.3rem;
  }
  .active-room-name {
    flex: 1;
    font-size: var(--t-sm);
    color: var(--paper);
  }
  .room-quiet-note {
    margin: 0.1rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.45;
  }
  .tree-trunk {
    display: grid;
    gap: 0.28rem;
    margin-left: 0.35rem;
    padding-left: 0.65rem;
    border-left: 2px solid var(--line);
  }
  .tree-branch,
  .tree-leaf-quiet {
    position: relative;
  }
  .tree-branch::before,
  .tree-leaf-quiet::before {
    content: '';
    position: absolute;
    left: -0.65rem;
    top: 0.92rem;
    width: 0.55rem;
    height: 1px;
    background: var(--line);
  }
  .tree-branch-summary,
  .tree-leaf-quiet {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.3rem 0.35rem;
    border-radius: var(--r-sm);
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .tree-branch-summary {
    cursor: pointer;
    list-style: none;
    font-weight: 700;
  }
  .tree-branch-summary:hover {
    background: var(--sunken);
  }
  .tree-branch-summary::-webkit-details-marker {
    display: none;
  }
  .tree-branch-summary::before {
    content: '▸';
    color: var(--muted);
    display: inline-block;
    transition: transform 0.14s ease;
  }
  .tree-branch[open] > .tree-branch-summary::before {
    transform: rotate(90deg);
    color: var(--sodium);
  }
  .tree-leaf-quiet {
    color: var(--muted);
    font-weight: 600;
    padding-left: 0.5rem;
  }
  .branch-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .room-go-btn {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--sodium);
    border-radius: 999px;
    padding: 0.12rem 0.52rem;
    font-size: 0.68rem;
    font-weight: 700;
    cursor: pointer;
    flex: none;
  }
  .room-go-btn:hover {
    border-color: var(--sodium);
    background: var(--raised);
  }
  .tree-branch-body {
    display: grid;
    gap: 0.32rem;
    margin-left: 0.55rem;
    padding: 0.25rem 0 0.3rem 0.55rem;
    border-left: 1px dashed var(--line);
  }
  .compact-cta {
    padding: 0.3rem 0.52rem;
  }
  .cta-ico {
    margin-right: 0.25rem;
    font-size: 0.92em;
  }
  .rail-tools-box {
    padding-top: 0.4rem;
    margin-top: 0.3rem;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }
  .rail-tools-kicker {
    font-size: 0.68rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .rail-tools-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(104px, 1fr));
    gap: 0.35rem;
  }
  .rail-tool-card {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-height: 2.75rem;
    padding: 0.38rem 0.55rem;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    text-align: left;
    cursor: pointer;
    transition: border-color 0.12s ease;
  }
  .rail-tool-card:hover {
    border-color: var(--sodium);
  }
  .rt-ico {
    font-size: 0.96rem;
    line-height: 1;
    flex: none;
  }
  .rt-copy {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .rt-copy strong {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--paper);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rt-copy small {
    font-size: 0.66rem;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .warn-cta {
    border-color: color-mix(in srgb, var(--warn) 60%, var(--line));
  }
  .cta-badge {
    display: inline-block;
    margin-left: 0.35rem;
    padding: 0.05rem 0.38rem;
    border-radius: 999px;
    font-size: 0.66rem;
    font-weight: 700;
    background: color-mix(in srgb, var(--sodium) 22%, transparent);
    color: var(--sodium);
    vertical-align: middle;
  }
  .warn-cta .cta-badge {
    background: color-mix(in srgb, var(--warn) 22%, transparent);
    color: var(--warn);
  }
</style>
