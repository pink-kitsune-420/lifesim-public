<script lang="ts">
  import { currentRoomOf, enterSpot, needRemedies, roomIdForOption, roomsOfPlace } from '@lifesim/bundled';
  import ActivityChoices from './ActivityChoices.svelte';
  import {
    categoryIcon,
    categoryReadyMeta,
    launcherIcon,
    launchersForCategory,
    launchersForView,
    openLauncher,
    splitLocalCategories,
    toolSubtitle,
  } from '../lib/navigation';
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
  let showToolsTab = $state(false);
  let quickOpen = $state(ui.narrow);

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

  const placeObj = $derived.by(() => {
    session.version;
    return session.game!.place(session.game!.player.location);
  });
  const place = $derived(placeObj.name);
  const rooms = $derived(roomsOfPlace(placeObj));
  const activeRoom = $derived.by(() => {
    session.version;
    return rooms.length > 1 ? currentRoomOf(session.game!, placeObj.id) : undefined;
  });
  const actLaunchers = $derived.by(() => {
    session.version;
    return launchersForView(session.game!, view, 'act');
  });
  const catSplit = $derived.by(() => {
    session.version;
    return splitLocalCategories(session.game!, view);
  });
  const branchLaunchers = $derived.by(() => {
    session.version;
    return launchersForCategory(session.game!, view, path.at(-1));
  });

  const needsSorted = $derived.by(() => {
    session.version;
    return visibleNeeds(session.game!, session.needSamples).sort((a, b) => a.priority - b.priority);
  });
  const urgentNeed = $derived(needsSorted.find((n) => n.priority < 0.35));
  const lowestNeed = $derived(needsSorted[0]);
  const urgentRemedy = $derived.by(() => {
    session.version;
    if (!urgentNeed) return null;
    return needRemedies(session.game!, urgentNeed.id, view.options).find((f) => f.leaf.option.enabled)?.leaf.option ?? null;
  });

  // Prioritize actions in the active room inside "Do right now" so the top quick actions feel immediately relevant!
  const quickHere = $derived.by(() => {
    if (!activeRoom || rooms.length < 2) return view.directNow.slice(0, 6);
    const inRoom = view.directNow.filter((o) => roomIdForOption(placeObj, o) === activeRoom.id);
    const rest = view.directNow.filter((o) => roomIdForOption(placeObj, o) !== activeRoom.id);
    return [...inRoom, ...rest].slice(0, 6);
  });

  function switchRoomHere(roomId: string) {
    session.mutate((g) => {
      enterSpot(g, g.player.location, roomId);
    });
  }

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
    showToolsTab && !path.length
      ? 'tools'
      : enginePath[0] === TREE.go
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
    showToolsTab = false;
    if (n.kind === 'branch') ui.enterBranch(n.label);
  }

  function switchTab(mode: 'here' | 'go' | 'people' | 'notYet' | 'tools') {
    q = '';
    adviceFor = '';
    if (path.length) ui.back(path.length);
    showToolsTab = mode === 'tools';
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
          Right Here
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
        <button type="button" class="mode-tab" aria-current={activeMode === 'tools' ? 'page' : undefined} onclick={() => switchTab('tools')}>
          Menus &amp; Tools
        </button>
      </nav>
      {#if !path.length || notYetBranchLabel}
        <div class="mode-utils" aria-label="Action utilities">
          {#if notYetBranchLabel}
            <button
              type="button"
              class="util-link"
              class:active={activeMode === 'notYet'}
              data-branch-label={notYetBranchLabel}
              onclick={() => switchTab('notYet')}
            >
              {notYetBranchLabel}
            </button>
          {/if}
          {#if !path.length}
            <button
              type="button"
              class="util-link pins-toggle"
              class:active={editingPins}
              aria-pressed={editingPins}
              onclick={() => (editingPins = !editingPins)}
            >
              {editingPins ? 'Done editing pins' : 'Edit pins'}
            </button>
          {/if}
        </div>
      {/if}
    {/if}

    {#if !q.trim() && !path.length && editingPins}
      <div class="groups pin-drawer">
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
      {#each session.pins as pin}
        {@const a = pinnedActivity(pin)}
        {#if a && !view.activities.some((item) => item.id === a.id)}
          <p class="pin-note">
            {a.label} is pinned. No eligible companions or activity here. <button onclick={() => session.togglePin(pin)}>Unpin {a.label}</button>
          </p>
        {/if}
      {/each}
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
    {:else if !path.length && showToolsTab}
      <div class="tools-tree">
        <section class="section-block" aria-label="Character and health">
          <h3>Character &amp; Health</h3>
          <div class="tool-grid">
            <button type="button" class="tool-tile" onclick={(e) => ui.open('health', e.currentTarget)}>
              <span class="tool-ico" aria-hidden="true">🩺</span>
              <span class="tool-copy">
                <strong>Health &amp; Mind</strong>
                <small>Vitals, meds, neuro &amp; identity</small>
              </span>
            </button>
            <button type="button" class="tool-tile" onclick={(e) => ui.openPause('me', e.currentTarget)}>
              <span class="tool-ico" aria-hidden="true">👤</span>
              <span class="tool-copy">
                <strong>Profile &amp; Skills</strong>
                <small>Stats, skills &amp; habits</small>
              </span>
            </button>
            {#if lowestNeed}
              <button
                type="button"
                class="tool-tile"
                onclick={() => {
                  showToolsTab = false;
                  adviceFor = lowestNeed!.id;
                  q = lowestNeed!.label;
                  searchBox.focus();
                }}
              >
                <span class="tool-ico" aria-hidden="true">✨</span>
                <span class="tool-copy">
                  <strong>Care for {lowestNeed.label.toLowerCase()}</strong>
                  <small>Find ways to restore it</small>
                </span>
              </button>
            {/if}
          </div>
        </section>

        <section class="section-block" aria-label="World and story">
          <h3>World &amp; Story</h3>
          <div class="tool-grid">
            <button type="button" class="tool-tile" onclick={(e) => ui.openPause('director', e.currentTarget)}>
              <span class="tool-ico" aria-hidden="true">🎬</span>
              <span class="tool-copy">
                <strong>Story Director</strong>
                <small>Tone, custom scenes &amp; calendar</small>
              </span>
            </button>
            <button type="button" class="tool-tile" onclick={(e) => ui.openPause('journal', e.currentTarget)}>
              <span class="tool-ico" aria-hidden="true">📖</span>
              <span class="tool-copy">
                <strong>Journal &amp; Calendar</strong>
                <small>Timeline, memories &amp; events</small>
              </span>
            </button>
            <button type="button" class="tool-tile" onclick={(e) => ui.openPause('settings', e.currentTarget)}>
              <span class="tool-ico" aria-hidden="true">⚙️</span>
              <span class="tool-copy">
                <strong>Settings &amp; Mods</strong>
                <small>Activity mode, density &amp; saves</small>
              </span>
            </button>
          </div>
        </section>

        <section class="section-block" aria-label="Place and quick bar tools">
          <h3>Place &amp; Quick Bar</h3>
          <div class="tool-grid">
            {#each actLaunchers.placeTools as tool (tool.id)}
              <button type="button" class="tool-tile" aria-label={tool.label} onclick={(e) => openLauncher(tool, e.currentTarget)}>
                <span class="tool-ico" aria-hidden="true">{launcherIcon(tool.id)}</span>
                <span class="tool-copy">
                  <strong>{tool.label.replace(/…$/, '')}</strong>
                  <small>{toolSubtitle(tool)}</small>
                </span>
              </button>
            {/each}
            <button
              type="button"
              class="tool-tile"
              class:active={editingPins}
              aria-pressed={editingPins}
              onclick={() => (editingPins = !editingPins)}
            >
              <span class="tool-ico" aria-hidden="true">📌</span>
              <span class="tool-copy">
                <strong>{editingPins ? 'Done pinning' : 'Pin shortcuts'}</strong>
                <small>{editingPins ? 'Tap ★ to keep on bar' : 'Customize quick bar'}</small>
              </span>
            </button>
          </div>
        </section>
      </div>
    {:else if !path.length}
      {#if urgentNeed}
        <section class="urgent-card" aria-label="Needs attention">
          <div class="urgent-head">
            <span class="urgent-tag">Needs attention</span>
            <strong>{urgentNeed.label}: {urgentNeed.word}</strong>
          </div>
          <div class="urgent-actions">
            {#if urgentRemedy}
              <button
                type="button"
                class="urgent-fix-btn"
                onclick={() => {
                  ui.close();
                  void session.perform(urgentRemedy.key);
                }}
              >
                {urgentRemedy.label}{#if urgentRemedy.note}
                  <small>· {urgentRemedy.note}</small>{/if}
              </button>
            {/if}
            <button
              type="button"
              class="urgent-more-btn"
              onclick={() => {
                adviceFor = urgentNeed!.id;
                q = urgentNeed!.label + ' ' + urgentNeed!.word;
                searchBox.focus();
              }}
            >
              Help with {urgentNeed.label.toLowerCase()}
            </button>
          </div>
        </section>
      {/if}

      {#if rooms.length > 1}
        <div class="act-room-bar" role="group" aria-label="Switch room in {place}">
          {#each rooms as rm (rm.id)}
            <button
              type="button"
              class="act-room-pill"
              class:active={activeRoom?.id === rm.id}
              aria-pressed={activeRoom?.id === rm.id}
              onclick={() => switchRoomHere(rm.id)}
            >
              {rm.name}
            </button>
          {/each}
        </div>
      {/if}

      {#if actLaunchers.venue.length}
        <section class="section-block" aria-label="Activity hubs here">
          <h3>Hubs at {place}</h3>
          <div class="hub-grid">
            {#each actLaunchers.venue as launcher (launcher.id)}
              <button
                type="button"
                class="branch launch-games"
                class:launch-warn={launcher.tone === 'warn'}
                onclick={(e) => openLauncher(launcher, e.currentTarget)}
              >
                <span class="hub-ico" aria-hidden="true">{launcherIcon(launcher.id)}</span>
                <span class="text">
                  <span class="label">
                    {launcher.label}{#if launcher.badge}
                      <span class="launch-badge">{launcher.badge}</span>{/if}
                  </span>
                  {#if launcher.subtitle}<span class="note">{launcher.subtitle}</span>{/if}
                </span>
                <span class="chev" aria-hidden="true">›</span>
              </button>
            {/each}
          </div>
        </section>
      {/if}

      {#if catSplit.main.length || catSplit.utility.length}
        <section class="section-block" aria-label="Browse by activity">
          <h3>Browse by activity</h3>
          <div class="categories">
            {#each catSplit.main as cat (cat.label)}
              {@const meta = categoryReadyMeta(session.game!, view, cat)}
              <button
                class="branch cat-tile"
                class:cat-locked={meta.allLocked}
                data-branch-label={cat.label}
                onclick={() => ui.enterBranch(TREE.do, cat.label)}
              >
                <span class="cat-left">
                  <span class="cat-ico" aria-hidden="true">{categoryIcon(cat.label)}</span>
                  <span class="cat-label">{cat.label}</span>
                </span>
                <span class="cat-meta" aria-hidden="true">
                  {meta.text}
                  <span>›</span>
                </span>
              </button>
            {/each}
          </div>
          {#if catSplit.utility.length}
            <div class="utility-divider" aria-hidden="true"><span>Phone &amp; time</span></div>
            <div class="categories utility-grid">
              {#each catSplit.utility as cat (cat.label)}
                {@const meta = categoryReadyMeta(session.game!, view, cat)}
                <button class="branch cat-tile utility-tile" data-branch-label={cat.label} onclick={() => ui.enterBranch(TREE.do, cat.label)}>
                  <span class="cat-left">
                    <span class="cat-ico" aria-hidden="true">{categoryIcon(cat.label)}</span>
                    <span class="cat-label">{cat.label}</span>
                  </span>
                  <span class="cat-meta" aria-hidden="true">
                    {meta.text}
                    <span>›</span>
                  </span>
                </button>
              {/each}
            </div>
          {/if}
        </section>
      {/if}

      {#if quickHere.length && !editingPins}
        <div class="quick-fold" class:open={quickOpen}>
          <button type="button" class="quick-fold-summary" aria-expanded={quickOpen} onclick={() => (quickOpen = !quickOpen)}>
            <span>{activeRoom ? `Quick actions · ${activeRoom.name}` : 'Quick actions right here'}</span>
            <span class="pill-count">{quickHere.length}</span>
          </button>
          {#if quickOpen}
            <ul class="rows quick-grid">
              {#each quickHere as opt (opt.key)}
                <li><OptionRow option={opt} pinning={editingPins} /></li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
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
          {#each branchLaunchers as launcher (launcher.id)}
            <button
              type="button"
              class="branch launch-games"
              class:launch-warn={launcher.tone === 'warn'}
              onclick={(e) => openLauncher(launcher, e.currentTarget)}
            >
              <span class="text">
                <span class="label">{launcher.label}</span>
                {#if launcher.subtitle}<span class="note">{launcher.subtitle}</span>{/if}
              </span>
              <span class="chev" aria-hidden="true">›</span>
            </button>
          {/each}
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
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.3rem;
    margin-bottom: 0.35rem;
  }
  .mode-tabs .mode-tab {
    min-width: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    min-height: 2.1rem;
    padding: 0.2rem 0.45rem;
    border: 1px solid var(--line);
    border-radius: 99px;
    background: var(--raised);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mode-tabs .mode-tab[aria-current='page'] {
    border-color: var(--sodium);
    background: var(--sodium);
    color: #1c2029;
  }
  .mode-utils {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.55rem;
    padding: 0 0.1rem;
  }
  .util-link {
    background: transparent;
    border: 0;
    padding: 0.15rem 0.25rem;
    color: var(--muted);
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .util-link:hover,
  .util-link.active {
    color: var(--sodium);
  }
  .util-link.pins-toggle {
    margin-left: auto;
  }
  @media (max-width: 520px) {
    .mode-tabs {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  .pin-drawer {
    margin-bottom: 0.75rem;
    padding-bottom: 0.65rem;
    border-bottom: 1px solid var(--line);
  }
  .mode-tabs .mode-tab[aria-current='page'] .pill-count {
    color: #1c2029;
  }
  .pill-count {
    font-size: 0.72rem;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .section-block {
    margin-bottom: 0.55rem;
  }
  .quick-grid {
    grid-template-columns: repeat(auto-fill, minmax(min(11rem, 100%), 1fr));
  }
  .categories {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(10.5rem, 100%), 1fr));
    gap: 0.35rem;
  }
  .utility-grid {
    grid-template-columns: repeat(auto-fill, minmax(min(11rem, 100%), 1fr));
  }
  .branch.cat-tile {
    width: 100%;
    min-height: 2.2rem;
    padding: 0.28rem 0.62rem;
    gap: 0.45rem;
  }
  .quick-fold {
    margin-top: 0.45rem;
    border-top: 1px solid var(--line);
    padding-top: 0.4rem;
  }
  .quick-fold-summary {
    width: 100%;
    border: 0;
    background: transparent;
    font-family: inherit;
    text-align: left;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    cursor: pointer;
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
    padding: 0.25rem 0.1rem 0.4rem;
  }
  .quick-fold-summary::before {
    content: '▸';
    margin-right: 0.35rem;
    display: inline-block;
    transition: transform 0.14s ease;
  }
  .quick-fold.open > .quick-fold-summary::before {
    transform: rotate(90deg);
    color: var(--sodium);
  }
  .quick-fold-summary > span:first-child {
    flex: 1;
  }
  .tools-tree {
    display: grid;
    gap: 0.55rem;
  }
  .cat-tile.cat-locked {
    opacity: 0.72;
  }
  .cat-left {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    min-width: 0;
  }
  .cat-ico {
    font-size: 0.92rem;
    line-height: 1;
    flex: none;
  }
  .cat-label {
    font-weight: 700;
    font-size: var(--t-sm);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cat-meta {
    color: var(--muted);
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .urgent-card {
    margin-bottom: 0.7rem;
    padding: 0.62rem 0.75rem;
    border-radius: 11px;
    border: 1px solid color-mix(in srgb, var(--warn, #f5b942) 55%, var(--line));
    background: color-mix(in srgb, var(--warn, #f5b942) 10%, var(--raised));
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }
  .urgent-head {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
    font-size: var(--t-sm);
  }
  .urgent-tag {
    font-size: 0.68rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 0.12rem 0.46rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--warn, #f5b942) 24%, transparent);
    color: var(--sodium);
  }
  .urgent-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .urgent-fix-btn {
    flex: 1 1 auto;
    min-height: 2.4rem;
    padding: 0.35rem 0.75rem;
    border-radius: 9px;
    border: 0;
    background: var(--sodium);
    color: #171b24;
    font-size: var(--t-sm);
    font-weight: 700;
    cursor: pointer;
    text-align: left;
  }
  .urgent-fix-btn small {
    font-weight: 600;
    opacity: 0.85;
  }
  .urgent-more-btn {
    min-height: 2.4rem;
    padding: 0.35rem 0.7rem;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .urgent-more-btn:hover {
    border-color: var(--sodium);
  }
  .act-room-bar {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 0.32rem;
    margin-bottom: 0.65rem;
    padding-bottom: 0.1rem;
  }
  .act-room-bar::-webkit-scrollbar {
    display: none;
  }
  .act-room-pill {
    flex: none;
    min-height: 2rem;
    padding: 0.22rem 0.68rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .act-room-pill.active {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
    font-weight: 700;
  }
  .hub-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .hub-grid .launch-games {
    flex: 0 1 auto;
    width: auto;
    min-width: 11.5rem;
    max-width: 100%;
    min-height: 2.25rem;
    justify-content: flex-start;
    gap: 0.48rem;
    padding: 0.3rem 0.62rem;
  }
  .hub-grid .launch-games .chev {
    margin-left: auto;
  }
  .hub-ico {
    font-size: 0.95rem;
    line-height: 1;
    flex: none;
  }
  .tool-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(13.5rem, 100%), 1fr));
    gap: 0.35rem;
  }
  .tool-tile {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.48rem;
    min-height: 2.4rem;
    padding: 0.34rem 0.62rem;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    text-align: left;
    cursor: pointer;
    transition:
      border-color 0.12s ease,
      background 0.12s ease;
  }
  .tool-tile:hover {
    border-color: var(--sodium);
  }
  .tool-tile.active {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 14%, var(--raised));
  }
  .tool-ico {
    font-size: 1.05rem;
    line-height: 1;
    flex: none;
  }
  .tool-copy {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 0.08rem;
  }
  .tool-copy strong {
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--paper);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tool-copy small {
    font-size: 0.7rem;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    margin: 0.35rem 0 0.25rem;
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .search {
    margin-bottom: 0.45rem;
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
    min-height: 2.25rem;
    padding: 0 0.72rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 9px;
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
    gap: 0.5rem;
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
    min-height: 2.3rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.55rem;
    text-align: left;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 9px;
    padding: 0.32rem 0.65rem;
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
  .launch-warn {
    border-color: color-mix(in srgb, var(--warn) 60%, var(--line));
  }
  .launch-badge {
    display: inline-block;
    margin-left: 0.35rem;
    padding: 0.05rem 0.4rem;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 700;
    background: color-mix(in srgb, var(--sodium) 20%, transparent);
    color: var(--sodium);
    vertical-align: middle;
  }
  .launch-warn .launch-badge {
    background: color-mix(in srgb, var(--warn) 22%, transparent);
    color: var(--warn);
  }
  .utility-divider {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.55rem 0 0.4rem;
    color: var(--muted);
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .utility-divider::before,
  .utility-divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--line);
  }
  .utility-tile {
    background: var(--sunken);
  }
</style>
