<script lang="ts">
  import { untrack } from 'svelte';
  import type { ActionView } from '../lib/shortcuts';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import ActivityChoices from './ActivityChoices.svelte';
  import OptionRow from './OptionRow.svelte';
  import SlotPanel from './SlotPanel.svelte';

  let { view }: { view: ActionView } = $props();

  let tab = $state<'here' | 'go'>('here');
  let query = $state('');

  const placeName = $derived.by(() => {
    session.version;
    return session.game!.place(session.game!.player.location).name;
  });

  // Clear inline search if the player moves to a different place.
  const placeId = $derived.by(() => {
    session.version;
    return session.game!.player.location;
  });
  let lastPlace = untrack(() => placeId);
  $effect(() => {
    if (placeId !== lastPlace) {
      lastPlace = placeId;
      query = '';
    }
  });

  const searchResult = $derived(query.trim() ? view.search(query) : null);

  // Track expanded categories & subgroups so collapsed <details> never mount hidden buttons.
  let toggledCats = $state<Record<string, boolean>>({});
  let toggledSubs = $state<Record<string, boolean>>({});
  let notYetOpen = $state(false);
  let toggledDistricts = $state<Record<string, boolean>>({});
  let toggledOtherWays = $state<Record<string, boolean>>({});

  const UTILITY_CATS = new Set(['Phone', 'Time']);
  const venueCategories = $derived(view.localCategories.filter((c) => !UTILITY_CATS.has(c.label)));
  const utilityCategories = $derived(view.localCategories.filter((c) => UTILITY_CATS.has(c.label)));
  const gamesCat = $derived(venueCategories.find((c) => c.label === 'Games' && c.enabledCount > 0));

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

        {#if gamesCat}
          <button type="button" class="game-launcher-cta" onclick={() => ui.open('games')}>
            <span class="cta-text">
              <strong>Play a game…</strong>
              <small>Choose game, opponent &amp; stakes</small>
            </span>
            <span class="cta-chev" aria-hidden="true">›</span>
          </button>
        {/if}

        {#each [...venueCategories, ...utilityCategories] as cat (cat.label)}
          {#if cat.totalCount > 0 || cat.panels.length > 0}
            {@const catOpen = isCatOpen(cat.label)}
            {#if cat === utilityCategories[0] && venueCategories.length > 0}
              <div class="rail-divider" aria-hidden="true"><span>Phone &amp; time</span></div>
            {/if}
            <details
              class="cat"
              class:utility-cat={UTILITY_CATS.has(cat.label)}
              open={catOpen}
              ontoggle={(e) => {
                toggledCats[cat.label] = (e.currentTarget as HTMLDetailsElement).open;
              }}
            >
              <summary class="cat-summary">
                <span class="cat-name">{cat.label}</span>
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

        {#if !view.localCategories.length && !view.notYet.length}
          <p class="empty">No local actions right now. Try <strong>Go</strong> to travel.</p>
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
    gap: 0.6rem;
    width: 100%;
    text-align: left;
    padding: 0.55rem 0.7rem;
    border-radius: var(--r-md);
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
    gap: 0.3rem;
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
</style>
