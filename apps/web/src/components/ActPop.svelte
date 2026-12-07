<script lang="ts">
  import { needRemedies } from '@lifesim/bundled';
  import ActivityChoices from './ActivityChoices.svelte';
  import { visibleNeeds } from '../lib/needs';
  import { pinnedActivity } from '../lib/shortcuts';
  import { tick, untrack } from 'svelte';
  import {
    branchAt,
    scoreOption,
    wordsOf,
    searchTree,
    SLOTS,
    type ActionOption,
    type ActBranch,
    type ActNode,
    type SharedActivity,
    type RenderedPanel,
  } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import PersonActions from './PersonActions.svelte';
  import ResidentRow from './ResidentRow.svelte';
  import OptionRow from './OptionRow.svelte';
  import Pop from './Pop.svelte';
  import SlotPanel from './SlotPanel.svelte';

  // Act (T-1404): one tree of everything you can do right now. Go / Do / People, a path back, and a box that
  // searches the whole tree by your own words.
  let {
    activities,
    solo,
    tree,
    catalog,
    options,
    categoryPanels,
    sharedByBranch,
    blockedByBranch,
  }: {
    categoryPanels: RenderedPanel[];
    blockedByBranch: Map<ActBranch, ActionOption[]>;
    sharedByBranch: Map<ActBranch, SharedActivity[]>;
    activities: SharedActivity[];
    solo: ActionOption[];
    tree: ActBranch;
    catalog: ActBranch;
    options: ActionOption[];
  } = $props();
  const enginePath = $derived(ui.pop?.path ?? []);
  // Local categories are shown on the first screen, so Do occupies no history entry.
  const path = $derived(enginePath[0] === 'Do' ? enginePath.slice(1) : enginePath);
  let scroller = $state<HTMLElement>();
  let previousPath: string[] | undefined;
  const positions = new Map<string, number>();
  $effect.pre(() => {
    const next = path;
    const body = scroller;
    if (!body) return;
    // Measure before Svelte replaces the old rows. Restore only when going up a level.
    const previous = previousPath;
    previousPath = next;
    if (!previous || JSON.stringify(previous) === JSON.stringify(next)) return;
    positions.set(JSON.stringify(previous), body.scrollTop);
    const top = next.length < previous.length ? (positions.get(JSON.stringify(next)) ?? 0) : 0;
    void tick().then(() => {
      if (next.length < previous.length) {
        const parentButton = [...body.querySelectorAll<HTMLButtonElement>('.branch, [data-branch-label]')].find(
          (el) => (el.dataset.branchLabel ?? el.querySelector('.label')?.textContent) === previous[next.length],
        );
        parentButton?.focus({ preventScroll: true });
      } else {
        body.closest('[role="dialog"]')?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
      }
      body.scrollTop = top;
    });
  });
  let q = $state('');
  let adviceFor = $state('');
  let searchBox: HTMLInputElement;
  const pageSize = 12;
  let expanded = $state({ query: '', limit: pageSize });
  const limit = $derived(q === expanded.query ? expanded.limit : pageSize);

  function clearSearch() {
    adviceFor = '';
    q = '';
    expanded = { query: '', limit: pageSize };
    searchBox.focus();
  }

  async function showMore() {
    const previous = limit;
    expanded = { query: q, limit: previous + pageSize };
    await tick();
    const firstNew = list?.querySelector<HTMLElement>('.rows li:nth-child(' + (previous + 1) + ')');
    (firstNew?.querySelector<HTMLElement>('button.opt:enabled') ?? firstNew)?.focus();
  }
  let editingPins = $state(false);

  const place = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.place(g.player.location).name;
  });
  const urgentNeed = $derived.by(() => {
    session.version;
    return visibleNeeds(session.game!, session.needSamples)
      .filter((n) => n.priority < 0.35)
      .sort((a, b) => a.priority - b.priority)[0];
  });
  const searchActivities = $derived.by(() => {
    const typed = wordsOf(q);
    if (adviceFor || !typed.length) return [];
    const g = session.game!;
    return activities.filter((a) => {
      const option = options.find((o) => o.key === a.companions[0]?.key);
      return option && scoreOption(g, option, typed, [a.label, 'Shared activities']) > 0;
    });
  });
  const at = $derived(branchAt(tree, enginePath));
  const localCategories = $derived(branchAt(tree, ['Do']).node.children);
  const jobsAvailable = $derived(session.game!.content.panels.all().some((p) => p.slot === SLOTS.jobs));
  const shared = $derived(sharedByBranch.get(at.node) ?? []);
  const category = $derived(enginePath[0] === 'Do' ? path[0] : undefined);
  const guidance = $derived(path.length === 1 ? categoryPanels.filter((p) => p.title === category) : []);
  // Disabled choices also belong beside their playable alternatives. The global Not yet list stays searchable.
  const blocked = $derived(blockedByBranch.get(at.node) ?? []);
  const origin = untrack(() => session.game!.player.location);
  $effect(() => {
    session.version;
    if (ui.pop?.kind === 'act' && session.game!.player.location !== origin) ui.close();
  });
  const found = $derived(adviceFor ? needRemedies(session.game!, adviceFor, options) : q.trim() ? searchTree(session.game!, catalog, q) : []);
  /** A mod that reads typed lines (the narrator): it can be asked to pick instead. */
  const asker = $derived(options.find((o) => o.input?.act && o.enabled));
  const panels = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.act, { viewer: g.player.id });
  });

  const destination = $derived(
    !adviceFor && /\b(job|jobs|work|employer|employment|hiring|career)\b/i.test(q)
      ? 'jobs'
      : !adviceFor && /\b(rent|bill|bills|budget|money|credit)\b/i.test(q)
        ? 'money'
        : undefined,
  );
  const title = $derived(q.trim() ? 'What do you do?' : at.node === tree ? 'All actions' : at.node.label);
  const sub = $derived(q.trim() ? 'Everything you can do right now that matches' : at.node === tree ? place : (at.node.note ?? ''));
  const count = (b: ActBranch) => {
    const n = b.children.length + (sharedByBranch.get(b)?.length ?? 0) + (blockedByBranch.get(b)?.length ?? 0);
    return `${n} ${n === 1 ? 'option' : 'options'}`;
  };

  function open(n: ActNode) {
    if (n.kind === 'branch') ui.enterBranch(n.label);
  }
  /** ↓ from the box into the list, ↑ / ↓ along it, ↑ from the top back to the box (T-1801). */
  let list = $state<HTMLElement | null>(null);
  function arrows(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [
      ...(list?.querySelectorAll<HTMLElement>(
        'button.branch, button.opt:enabled, .resident button:enabled, .more-results, .person-actions summary',
      ) ?? []),
    ];
    const visible = rows.filter((row) => row.checkVisibility());
    if (!visible.length) return;
    const at = visible.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (at < 0 ? 0 : Math.min(visible.length - 1, at + 1)) : at - 1;
    e.preventDefault();
    if (next < 0) document.getElementById('act-q')?.focus();
    else visible[next]!.focus();
  }
  function searchSubmit() {
    // Submitting a search selects a result. Only activating a choice can commit it.
    if (q.trim())
      list?.querySelector<HTMLButtonElement>('.rows .opt:enabled, .activities button:enabled, [data-planning-link], .ask:enabled')?.focus();
  }
  function ask() {
    if (!asker || !q.trim()) return;
    void session.perform(asker.key, q.trim());
  }
</script>

<Pop bind:scroller back={path.length ? () => ui.back() : undefined} {title} label="What do you do?" {sub} wide>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="keys" bind:this={list} onkeydown={arrows}>
    <form
      class="search"
      onsubmit={(e) => {
        e.preventDefault();
        searchSubmit();
      }}
    >
      <label for="act-q">What do you do?</label>
      <div class="search-field">
        <input
          bind:this={searchBox}
          data-observe-text="Action search"
          id="act-q"
          type="search"
          bind:value={q}
          placeholder="Try coffee, food or a place"
          autocomplete="off"
          maxlength="120"
          oninput={() => {
            adviceFor = '';
            expanded = { query: '', limit: pageSize };
          }}
        />
        {#if q}<button type="button" class="clear" onclick={clearSearch}>Clear search</button>{/if}
      </div>
    </form>

    {#each panels as p (p.id)}
      <div class="panel"><SlotPanel panel={p} /></div>
    {/each}

    {#if q.trim()}
      <ul class="rows">
        {#each found.slice(0, limit) as f (f.leaf.option.key)}
          <li tabindex="-1">
            <OptionRow
              option={f.leaf.option}
              label={f.leaf.label}
              note={[
                ...(f.trail[0] === 'Go' ? [] : [session.game!.place(session.game!.player.location).name]),
                ...(f.trail[0] === 'Do' ? f.trail.slice(1) : f.trail),
                f.leaf.note,
                f.leaf.option.actionId === 'core-life.cook'
                  ? 'Uses one bag of groceries'
                  : f.leaf.option.actionId === 'core-life.eat'
                    ? 'From your inventory'
                    : '',
              ]
                .filter(Boolean)
                .join(' › ')}
            />
          </li>
        {/each}
      </ul>
      {#if found.length > limit}<button class="more-results" onclick={showMore}>Show more results ({found.length - limit} remaining)</button>{/if}
      {#if searchActivities.length}<ActivityChoices choices={searchActivities} {place} pinning />{/if}
      {#if destination}<button class="branch" data-planning-link onclick={(e) => ui.openPlanning(destination!, e.currentTarget)}>
          {destination === 'jobs' ? 'Jobs · employers and openings' : 'Money · rent, bills and budget'}
        </button>{/if}
      {#if !found.length && !searchActivities.length && !destination}<p class="none">Nothing you can do here fits. Try other words.</p>{/if}
      {#if asker}
        <button class="ask" onclick={ask} disabled={!!session.game?.pending}>{asker.label}: “{q.trim()}”</button>
      {/if}
    {:else}
      {#if !path.length}
        <nav class="routes" aria-label="Explore">
          <button class="branch" data-branch-label="Go" onclick={() => ui.enterBranch('Go')}>Go somewhere <span aria-hidden="true">›</span></button>
          <button class="branch" data-branch-label="People" onclick={() => ui.enterBranch('People')}>
            People here <span aria-hidden="true">›</span>
          </button>
          {#if jobsAvailable && !localCategories.some((n) => n.label === 'Work')}<button
              class="branch"
              onclick={(e) => ui.openPlanning('jobs', e.currentTarget)}
            >
              Work <span aria-hidden="true">›</span>
            </button>{/if}
        </nav>
        {#if localCategories.length}<h3>Browse by activity</h3>
          <div class="categories">
            {#each localCategories as category}
              <button class="branch" data-branch-label={category.label} onclick={() => ui.enterBranch('Do', category.label)}>
                {category.label} <span aria-hidden="true">›</span>
              </button>
            {/each}
          </div>
        {/if}
        <div class="menu-tools">
          {#if urgentNeed}<button
              class="goal"
              onclick={() => {
                adviceFor = urgentNeed!.id;
                q = urgentNeed!.label + ' ' + urgentNeed!.word;
                searchBox.focus();
              }}
            >
              Help with {urgentNeed.label.toLowerCase()}
            </button>
          {:else}<button
              class="goal"
              onclick={() => {
                adviceFor = 'need.food';
                q = 'get food';
                searchBox.focus();
              }}
            >
              Find food
            </button>{/if}
          <button aria-pressed={editingPins} onclick={() => (editingPins = !editingPins)}>{editingPins ? 'Done pinning' : 'Edit pins'}</button>
        </div>
        {#if editingPins}<div class="groups">
            {#if solo.length}<div class="action-group" role="group" aria-label="On your own">
                <h3>On your own</h3>
                {#each solo as option (option.key)}<OptionRow {option} pinning={editingPins} />{/each}
              </div>{/if}
            {#if activities.length}<div class="action-group" role="group" aria-label="With someone">
                <h3>With someone</h3>
                <ActivityChoices choices={activities} {place} pinning={editingPins} />
              </div>{/if}
          </div>
        {/if}
        {#each session.pins as pin}
          {@const a = pinnedActivity(pin)}
          {#if a && !activities.some((item) => item.id === a.id)}
            <p>
              {a.label} is pinned. No eligible companions or activity here. <button onclick={() => session.togglePin(pin)}>Unpin {a.label}</button>
            </p>
          {/if}
        {/each}
      {:else}
        <nav class="crumbs" aria-label="Where you are in the menu">
          <button onclick={() => ui.back(path.length)}>All actions</button>
          {#each path as label, i (i)}
            <span aria-hidden="true">›</span>
            <button aria-current={i === path.length - 1 ? 'page' : undefined} onclick={() => ui.back(path.length - i - 1)}>{label}</button>
          {/each}
        </nav>
        {#if at.node.who}
          {#key at.node.who}<PersonActions branch={at.node} {activities} {options} />{/key}
        {:else}
          <div class="branch-options">
            {#if at.node.children.length}<ul class="rows">
                {#each at.node.children as n, i (n.kind === 'leaf' ? n.option.key : `${n.label}/${i}`)}
                  <li>
                    {#if n.kind === 'branch' && n.who}
                      {@const talk = n.children.find((child) => child.kind === 'leaf' && child.option.actionId === 'talk.start')}
                      <ResidentRow name={n.label} talk={talk?.kind === 'leaf' ? talk.option : undefined} inspect={() => open(n)} />
                    {:else if n.kind === 'branch'}
                      <button class="branch" onclick={() => open(n)}>
                        <span class="text">
                          <span class="label">{n.label}</span>
                          <span class="note">{n.note ?? count(n)}</span>
                        </span>
                        <span class="chev" aria-hidden="true">›</span>
                      </button>
                    {:else}
                      <OptionRow option={n.option} label={n.label} note={n.note ?? ''} />
                    {/if}
                  </li>
                {/each}
              </ul>{/if}
            {#if shared.length}<ActivityChoices choices={shared} {place} pinning showArt={false} />{/if}
            {#each blocked as option (option.key)}<OptionRow {option} />{/each}
            {#each guidance as panel (panel.id)}<SlotPanel {panel} showTitle={false} />{/each}
          </div>
          {#if !at.node.children.length && !guidance.length && !shared.length && !blocked.length}<p class="none">
              {at.node.label === 'People' ? 'Nobody else is here.' : 'Nothing here.'}
            </p>{/if}
        {/if}
      {/if}
    {/if}
  </div>
</Pop>

<style>
  .menu-tools,
  .routes,
  .categories {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .routes {
    align-items: center;
    margin-bottom: 0.8rem;
  }
  .routes button,
  .categories button {
    flex: 0 1 auto;
    font-size: var(--t-sm);
    gap: 0.35rem;
    width: auto;
    min-height: 2.75rem;
    padding: 0.35rem 0.65rem;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: var(--r-md);
    font-weight: 600;
  }
  .menu-tools {
    margin-top: 0.8rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--line);
  }
  .menu-tools button {
    padding: 0.4rem;
    min-height: 2.75rem;
    color: var(--sodium);
    border: 0;
    background: transparent;
  }
  .categories {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr));
  }
  .routes span,
  .categories span {
    color: var(--muted);
  }
  .groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
    gap: 0.8rem;
    align-items: start;
  }
  @media (min-width: 340px) and (max-width: 600px) {
    .groups {
      grid-template-columns: 1fr;
    }
  }
  .action-group {
    min-width: 0;
    display: grid;
    gap: 0.4rem;
  }
  h3 {
    margin: 0.65rem 0 0.3rem;
    font-size: var(--t-sm);
  }
  .search {
    margin-bottom: 0.75rem;
  }
  .search-field {
    display: flex;
    gap: 0.35rem;
  }
  .search-field input {
    min-width: 0;
    flex: 1;
  }
  .clear,
  .more-results {
    color: var(--sodium);
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    min-height: 2.75rem;
    padding: 0.35rem 0.75rem;
  }
  .more-results {
    width: 100%;
    margin: 0.45rem 0;
  }
  .search label {
    display: block;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--muted);
    margin-bottom: 0.3rem;
  }
  .search input {
    width: 100%;
    min-height: 2.75rem;
    padding: 0 0.85rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .search input::-webkit-search-cancel-button {
    display: none;
  }
  .search input:focus {
    border-color: var(--sodium);
    outline: none;
  }
  .panel {
    margin-bottom: 0.75rem;
  }
  .crumbs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.15rem 0.35rem;
    margin-bottom: 0.6rem;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .crumbs button {
    background: none;
    border: 0;
    padding: 0.3rem 0.15rem;
    min-height: 2rem;
    color: var(--sodium);
  }
  .crumbs button[aria-current='page'] {
    color: var(--paper);
    font-weight: 700;
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .branch-options {
    display: grid;
    gap: 0.5rem;
  }
  .branch-options .rows,
  .branch-options :global(.choices) {
    gap: 0.5rem;
  }
  .branch-options :global(.opt) {
    padding: 0.625rem 0.875rem;
  }
  .rows li {
    display: flex;
  }
  .branch {
    flex: 1;
    min-width: 0;
    min-height: 2.75rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    text-align: left;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0.45rem 0.85rem;
  }
  .branch:hover {
    border-color: var(--sodium);
  }
  .branch .label {
    font-weight: 700;
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .note {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .chev {
    color: var(--muted);
    font-size: var(--t-lg);
  }
  .none {
    color: var(--muted);
    margin: 0.5rem 0;
  }
  .ask {
    width: 100%;
    margin-top: 0.6rem;
    min-height: 2.75rem;
    text-align: left;
    background: transparent;
    border: 1px dashed var(--line);
    border-radius: 10px;
    padding: 0.45rem 0.85rem;
    color: var(--muted);
  }
</style>
