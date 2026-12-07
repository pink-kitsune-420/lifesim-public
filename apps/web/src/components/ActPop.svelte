<script lang="ts">
  import { needRemedies } from '@lifesim/bundled';
  import ActivityChoices from './ActivityChoices.svelte';
  import { visibleNeeds } from '../lib/needs';
  import { pinnedActivity, type ActionView } from '../lib/shortcuts';
  import { tick, untrack } from 'svelte';
  import { branchAt, SLOTS, TREE, type ActBranch, type ActNode } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import PersonActions from './PersonActions.svelte';
  import ResidentRow from './ResidentRow.svelte';
  import OptionRow from './OptionRow.svelte';
  import Pop from './Pop.svelte';
  import SlotPanel from './SlotPanel.svelte';

  let { view }: { view: ActionView } = $props();

  const enginePath = $derived(ui.pop?.path ?? []);
  const path = $derived(enginePath[0] === TREE.do ? enginePath.slice(1) : enginePath);

  let scroller = $state<HTMLElement>();
  let previousPath: string[] | undefined;
  const positions = new Map<string, number>();

  $effect.pre(() => {
    const next = path;
    const body = scroller;
    if (!body) return;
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
  let editingPins = $state(false);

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

  const place = $derived.by(() => {
    session.version;
    return session.game!.place(session.game!.player.location).name;
  });

  const needsSorted = $derived.by(() => {
    session.version;
    return visibleNeeds(session.game!, session.needSamples).sort((a, b) => a.priority - b.priority);
  });
  const urgentNeed = $derived(needsSorted.find((n) => n.priority < 0.35));
  const lowestNeed = $derived(needsSorted[0]);

  const at = $derived(branchAt(view.tree, enginePath));
  const shared = $derived(view.sharedByBranch.get(at.node) ?? []);
  const category = $derived(enginePath[0] === TREE.do ? path[0] : undefined);
  const guidance = $derived(path.length === 1 ? view.panels.filter((p) => p.title === category) : []);
  const blocked = $derived(view.blockedByBranch.get(at.node) ?? []);

  const origin = untrack(() => session.game!.player.location);
  $effect(() => {
    session.version;
    if (ui.pop?.kind === 'act' && session.game!.player.location !== origin) ui.close();
  });

  const searchResult = $derived(
    adviceFor
      ? { options: needRemedies(session.game!, adviceFor, view.options), activities: [], sections: [] }
      : q.trim()
        ? view.search(q)
        : { options: [], activities: [], sections: [] },
  );

  const asker = $derived(view.options.find((o) => o.input?.act && o.enabled));
  const panels = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.act, { viewer: g.player.id });
  });

  const activeMode = $derived(
    enginePath[0] === TREE.go
      ? 'go'
      : enginePath[0] === TREE.people
        ? 'people'
        : enginePath[0] === TREE.do && path[0]?.startsWith(`${TREE.notYet} (`)
          ? 'notYet'
          : 'here',
  );

  const notYetBranchLabel = $derived(
    branchAt(view.tree, [TREE.do]).node.children.find((n) => n.kind === 'branch' && n.label.startsWith(`${TREE.notYet} (`))?.label,
  );

  const title = $derived(q.trim() ? 'What do you do?' : at.node === view.tree ? 'All actions' : at.node.label);
  const sub = $derived(q.trim() ? 'Matching actions, places, and menus' : at.node === view.tree ? place : (at.node.note ?? ''));

  const count = (b: ActBranch) => {
    const n = b.children.length + (view.sharedByBranch.get(b)?.length ?? 0) + (view.blockedByBranch.get(b)?.length ?? 0);
    return `${n} ${n === 1 ? 'option' : 'options'}`;
  };

  function open(n: ActNode) {
    if (n.kind === 'branch') ui.enterBranch(n.label);
  }

  function switchTab(mode: 'here' | 'go' | 'people' | 'notYet') {
    q = '';
    adviceFor = '';
    if (path.length) ui.back(path.length);
    if (mode === 'go') ui.enterBranch(TREE.go);
    else if (mode === 'people') ui.enterBranch(TREE.people);
    else if (mode === 'notYet' && notYetBranchLabel) ui.enterBranch(TREE.do, notYetBranchLabel);
  }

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
    const idx = visible.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (idx < 0 ? 0 : Math.min(visible.length - 1, idx + 1)) : idx - 1;
    e.preventDefault();
    if (next < 0) document.getElementById('act-q')?.focus();
    else visible[next]!.focus();
  }

  function searchSubmit() {
    if (q.trim()) {
      list?.querySelector<HTMLButtonElement>('.rows .opt:enabled, .activities button:enabled, [data-planning-link], .ask:enabled')?.focus();
    }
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
          placeholder="Search actions, places, people, or menus…"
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

    {#if !q.trim()}
      <nav class="mode-tabs" aria-label="Action areas">
        <button
          type="button"
          class="mode-tab"
          aria-current={activeMode === 'here' && !path.length ? 'page' : undefined}
          onclick={() => switchTab('here')}
        >
          Here
        </button>
        <button
          type="button"
          class="branch mode-tab"
          data-branch-label="Go"
          aria-current={activeMode === 'go' ? 'page' : undefined}
          onclick={() => switchTab('go')}
        >
          Go somewhere
        </button>
        <button
          type="button"
          class="branch mode-tab"
          data-branch-label="People"
          aria-current={activeMode === 'people' ? 'page' : undefined}
          onclick={() => switchTab('people')}
        >
          People here {#if view.people.length}<span class="pill-count" aria-hidden="true">{view.people.length}</span>{/if}
        </button>
        {#if notYetBranchLabel}
          <button
            type="button"
            class="branch mode-tab"
            data-branch-label={notYetBranchLabel}
            aria-current={activeMode === 'notYet' ? 'page' : undefined}
            onclick={() => switchTab('notYet')}
          >
            {notYetBranchLabel}
          </button>
        {/if}
      </nav>
    {/if}

    {#each panels as p (p.id)}
      <div class="panel"><SlotPanel panel={p} /></div>
    {/each}

    {#if q.trim()}
      {#if searchResult.options.length}
        <ul class="rows">
          {#each searchResult.options.slice(0, limit) as f (f.leaf.option.key)}
            <li tabindex="-1">
              <OptionRow
                option={f.leaf.option}
                label={f.leaf.label}
                note={[
                  ...(f.trail[0] === TREE.go ? [] : [place]),
                  ...(f.trail[0] === TREE.do ? f.trail.slice(1) : f.trail),
                  f.leaf.note ?? f.leaf.option.note,
                ]
                  .filter(Boolean)
                  .join(' › ')}
              />
            </li>
          {/each}
        </ul>
      {/if}
      {#if searchResult.options.length > limit}
        <button class="more-results" onclick={showMore}>Show more results ({searchResult.options.length - limit} remaining)</button>
      {/if}
      {#if searchResult.activities.length}
        <ActivityChoices choices={searchResult.activities} {place} pinning />
      {/if}
      {#each searchResult.sections as sec (sec.id)}
        <button class="branch hub-match" data-planning-link onclick={(e) => ui.openPlanning(sec.id, e.currentTarget)}>
          <span class="text">
            <span class="label">{sec.label}</span>
            {#if sec.summary}<span class="note">{sec.summary}</span>{/if}
          </span>
          <span class="chev" aria-hidden="true">›</span>
        </button>
      {/each}
      {#if !searchResult.options.length && !searchResult.activities.length && !searchResult.sections.length}
        <p class="none">Nothing you can do here fits. Try other words.</p>
      {/if}
      {#if asker}
        <button class="ask" onclick={ask} disabled={!!session.game?.pending}>{asker.label}: “{q.trim()}”</button>
      {/if}
    {:else if !path.length}
      {#if view.directNow.length}
        <section class="section-block" aria-label="Quick actions here">
          <h3>Do right now</h3>
          <ul class="rows quick-grid">
            {#each view.directNow.slice(0, 4) as opt (opt.key)}
              <li><OptionRow option={opt} pinning={editingPins} /></li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if view.localCategories.length}
        <section class="section-block" aria-label="Browse by activity">
          <h3>Browse by activity</h3>
          <div class="categories">
            {#each view.localCategories as cat (cat.label)}
              <button class="branch cat-tile" data-branch-label={cat.label} onclick={() => ui.enterBranch(TREE.do, cat.label)}>
                <span class="cat-label">{cat.label}</span>
                <span class="cat-meta" aria-hidden="true">
                  {cat.enabledCount > 0 ? cat.enabledCount : cat.blockedCount ? `${cat.blockedCount} locked` : 0}
                  <span>›</span>
                </span>
              </button>
            {/each}
          </div>
        </section>
      {/if}

      <div class="menu-tools">
        {#if urgentNeed}
          <button
            class="goal"
            onclick={() => {
              adviceFor = urgentNeed!.id;
              q = urgentNeed!.label + ' ' + urgentNeed!.word;
              searchBox.focus();
            }}
          >
            Help with {urgentNeed.label.toLowerCase()}
          </button>
        {:else if lowestNeed}
          <button
            class="goal"
            onclick={() => {
              adviceFor = lowestNeed!.id;
              q = lowestNeed!.label;
              searchBox.focus();
            }}
          >
            Care for {lowestNeed.label.toLowerCase()}
          </button>
        {/if}
        <button aria-pressed={editingPins} onclick={() => (editingPins = !editingPins)}>{editingPins ? 'Done pinning' : 'Edit pins'}</button>
      </div>

      {#if editingPins}
        <div class="groups">
          {#if view.solo.length}
            <div class="action-group" role="group" aria-label="On your own">
              <h3>On your own</h3>
              {#each view.solo as option (option.key)}<OptionRow {option} pinning />{/each}
            </div>
          {/if}
          {#if view.activities.length}
            <div class="action-group" role="group" aria-label="With someone">
              <h3>With someone</h3>
              <ActivityChoices choices={view.activities} {place} pinning />
            </div>
          {/if}
        </div>
      {/if}

      {#each session.pins as pin}
        {@const a = pinnedActivity(pin)}
        {#if a && !view.activities.some((item) => item.id === a.id)}
          <p class="pin-note">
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
        {@const person = view.people.find((p) => p.who === at.node.who)}
        {#if person}
          {#key person.who}<PersonActions {person} />{/key}
        {/if}
      {:else}
        <div class="branch-options">
          {#if path.at(-1) === 'Games' && view.localCategories.some((c) => c.label === 'Games' && c.enabledCount > 0)}
            <button type="button" class="branch launch-games" onclick={() => ui.open('games')}>
              <span class="text">
                <span class="label">Play a game…</span>
                <span class="note">Choose game, opponent &amp; stakes in one place</span>
              </span>
              <span class="chev" aria-hidden="true">›</span>
            </button>
          {/if}
          {#if activeMode === 'go' && path.length === 1 && view.nearbyPlaces.length}
            <section class="section-block" aria-label="Nearby places">
              <h3>Nearby</h3>
              <ul class="rows">
                {#each view.nearbyPlaces as dest (dest.option.key)}
                  <li>
                    <OptionRow option={dest.option} label={dest.label} note={[dest.district, dest.note].filter(Boolean).join(' · ')} />
                  </li>
                {/each}
              </ul>
            </section>
            <h3>All districts</h3>
          {/if}

          {#if at.node.children.length}
            <ul class="rows">
              {#each at.node.children as n, i (n.kind === 'leaf' ? n.option.key : `${n.label}/${i}`)}
                <li>
                  {#if n.kind === 'branch' && n.who}
                    {@const person = view.people.find((p) => p.who === n.who)}
                    <ResidentRow name={n.label} talk={person?.primary} inspect={() => open(n)} />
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
            </ul>
          {/if}

          {#if shared.length}<ActivityChoices choices={shared} {place} pinning showArt={false} />{/if}
          {#each blocked as option (option.key)}<OptionRow {option} />{/each}
          {#each guidance as panel (panel.id)}<SlotPanel {panel} showTitle={false} />{/each}
        </div>
        {#if !at.node.children.length && !guidance.length && !shared.length && !blocked.length}
          <p class="none">{at.node.label === TREE.people ? 'Nobody else is here.' : 'Nothing here.'}</p>
        {/if}
      {/if}
    {/if}
  </div>
</Pop>

<style>
  .mode-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-bottom: 0.85rem;
  }
  .mode-tabs .mode-tab {
    flex: 0 0 auto;
    width: auto;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 2.35rem;
    padding: 0.3rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 99px;
    background: var(--raised);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 700;
  }
  .mode-tabs .mode-tab[aria-current='page'] {
    border-color: var(--sodium);
    background: var(--sodium);
    color: #1c2029;
  }
  .mode-tabs .mode-tab[aria-current='page'] .pill-count {
    color: #1c2029;
  }
  .pill-count {
    font-size: 0.75rem;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .section-block {
    margin-bottom: 0.8rem;
  }
  .quick-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .categories {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(9.5rem, 100%), 1fr));
    gap: 0.4rem;
  }
  .cat-tile {
    padding: 0.45rem 0.75rem;
  }
  .cat-label {
    font-weight: 700;
    font-size: var(--t-sm);
  }
  .cat-meta {
    color: var(--muted);
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
  }
  .menu-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 0.9rem;
    margin-top: 0.7rem;
    padding-top: 0.45rem;
    border-top: 1px solid var(--line);
  }
  .menu-tools button {
    padding: 0.35rem 0.2rem;
    min-height: 2.5rem;
    color: var(--sodium);
    border: 0;
    background: transparent;
    font-size: var(--t-sm);
    font-weight: 600;
  }
  .groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
    gap: 0.8rem;
    align-items: start;
    margin-top: 0.5rem;
  }
  .action-group {
    min-width: 0;
    display: grid;
    gap: 0.4rem;
  }
  h3 {
    margin: 0.5rem 0 0.35rem;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .search {
    margin-bottom: 0.65rem;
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
    margin-bottom: 0.25rem;
  }
  .search input {
    width: 100%;
    min-height: 2.65rem;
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
  .launch-games {
    border-color: var(--sodium);
    background: var(--raised);
  }
  .rows li {
    display: flex;
  }
  .branch {
    flex: 1;
    width: 100%;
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
  .hub-match {
    margin-top: 0.4rem;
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
  .pin-note {
    font-size: var(--t-xs);
    color: var(--muted);
    margin: 0.5rem 0 0;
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
