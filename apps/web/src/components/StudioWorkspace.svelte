<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import { useStudio } from '../lib/studio/session.svelte';
  import { sectionId } from '../lib/studio/sections';

  let {
    viewport,
    children,
    editing,
    page,
    openEditor,
  }: {
    viewport: Snippet;
    children: Snippet;
    editing: boolean;
    page: string;
    openEditor: () => void;
  } = $props();
  const studio = useStudio();
  const view = studio.view;
  let root: HTMLDivElement;
  let rail = $state<HTMLElement>();
  let split = $state('Balanced');
  let collapsed = $state(false);
  $effect(() => {
    view.stage = editing && !collapsed;
  });
  $effect(() => {
    const wide = window.matchMedia('(min-width:961px)');
    function expand() {
      if (wide.matches) collapsed = false;
    }
    wide.addEventListener('change', expand);
    return () => wide.removeEventListener('change', expand);
  });
  const positions = new Map<string, number>();
  let lastPage: string | undefined;
  let revision = 0;
  let returnFocus: HTMLElement | undefined;
  const pane = () => root.querySelector<HTMLElement>('[data-studio-scroll]');
  // Remember independent positions when the Wizard step or Lab workspace changes.
  $effect.pre(() => {
    const key = page;
    untrack(() => {
      const node = root?.querySelector<HTMLElement>('[data-studio-scroll]');
      if (node && lastPage !== undefined) positions.set(lastPage, node.scrollTop);
      lastPage = key;
      const request = ++revision;
      void tick().then(() => {
        if (!root?.isConnected || request !== revision) return;
        const panel = pane();
        if (panel) panel.scrollTop = positions.get(key) ?? 0;
        root
          .querySelector<HTMLElement>('[aria-current=step], [role=tab][aria-selected=true]')
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
    });
  });
  $effect(() => {
    const nav = rail;
    const selected = view.category;
    if (!nav) return;
    const observer = new ResizeObserver(reveal);
    function reveal() {
      if (!nav?.isConnected) return;
      const active = Array.from(nav.querySelectorAll<HTMLButtonElement>('.region-list button')).find((b) =>
        selected ? b.getAttribute('aria-label') === 'Browse ' + selected : !b.getAttribute('aria-label'),
      );
      if (!active) return;
      const list = active.parentElement!;
      if (nav.scrollWidth > nav.clientWidth)
        nav.scrollLeft = selected ? active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2 : 0;
      else list.scrollTop = active.offsetTop - list.offsetTop - (list.clientHeight - active.offsetHeight) / 2;
    }
    observer.observe(nav);
    return () => observer.disconnect();
  });
  function navigate(e: KeyboardEvent) {
    if (!rail || e.altKey || e.metaKey || e.ctrlKey) return;
    const list = Array.from(rail.querySelectorAll('button'));
    const i = list.indexOf(e.target as HTMLButtonElement);
    if (i < 0) return;
    const delta = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0;
    if (!delta && !['Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    list[e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + delta + list.length) % list.length]?.focus();
  }
  async function jump(dest: 'filter' | 'timeline' | 'presets' | 'guided' | 'search', category = '') {
    if (!editing) {
      openEditor();
      await tick();
    }
    if (dest === 'search') {
      view.category = '';
      view.mode = 'Basic';
    }
    if (dest === 'filter') {
      view.search = '';
      view.category = category;
      view.mode = 'Basic';
    }
    await tick();
    if (!root?.isConnected) return;
    const scroll = pane();
    if (!scroll) return;
    // A section pick or Guided goes back to the page and closes the full list, so no control is shown twice.
    if ((dest === 'filter' && category) || dest === 'guided') {
      const adv = scroll.querySelector<HTMLDetailsElement>('details.adv-inspector');
      if (adv?.open) {
        // The page shows again on the toggle event; wait for it before scrolling to the page.
        const closed = new Promise((resolve) => adv.addEventListener('toggle', resolve, { once: true }));
        adv.open = false;
        await closed;
        await tick();
        if (!root?.isConnected) return;
      }
    }
    // Search, presets, saved looks and the Overview live in the full settings list.
    if (dest !== 'guided' && !(dest === 'filter' && category)) {
      const adv = scroll.querySelector<HTMLDetailsElement>('details.adv-inspector');
      if (adv && !adv.open) {
        // The list renders on the toggle event; wait for it before looking inside.
        const opened = new Promise((resolve) => adv.addEventListener('toggle', resolve, { once: true }));
        adv.open = true;
        await opened;
        await tick();
      }
    }
    if (dest === 'filter' && category) {
      // A section pick lands on its block: scroll only the editor pane, then focus the block's heading.
      let block: HTMLElement | null = null;
      for (let i = 0; i < 3 && !block; i++) {
        block = scroll.querySelector<HTMLElement>('[data-section-block="' + sectionId(category) + '"]');
        if (!block) await tick();
      }
      if (!root?.isConnected) return;
      if (!block) {
        scroll.scrollTop = 0;
        return;
      }
      scroll.scrollTop += block.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      (block.querySelector<HTMLElement>('[data-section-heading]') ?? block).focus({ preventScroll: true });
    } else if (dest === 'search' || dest === 'filter') {
      scroll.scrollTop = 0;
      if (dest === 'search') {
        const field = scroll.querySelector<HTMLInputElement>('[data-studio-search]');
        field?.focus({ preventScroll: true });
        field?.select();
      }
    } else {
      const node = scroll.querySelector<HTMLElement>('[data-section="' + dest + '"]');
      if (!node) return;
      if (node instanceof HTMLDetailsElement) node.open = true;
      const target = node.querySelector<HTMLElement>(':scope > summary') ?? node;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start', inline: 'nearest' });
    }
  }
  function keyboard(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing || e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (
        !root ||
        root.closest('[inert]') ||
        Array.from(document.querySelectorAll('[aria-modal=true]')).some((el) => !el.contains(root) && !root.contains(el))
      )
        return;
      e.preventDefault();
      const active = document.activeElement;
      // From a section heading (where a rail pick lands), Escape returns to that section in the rail.
      if (active instanceof HTMLElement && active.hasAttribute('data-section-heading'))
        returnFocus = rail?.querySelector<HTMLElement>('[aria-label="Browse ' + view.category + '"]') ?? active;
      else if (active instanceof HTMLElement && !active.hasAttribute('data-studio-search')) returnFocus = active;
      void jump('search');
    } else if (e.key === 'Escape' && e.target instanceof HTMLInputElement && e.target.hasAttribute('data-studio-search')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (view.search) view.search = '';
      else {
        const previous = returnFocus?.isConnected ? returnFocus : rail?.querySelector('button');
        previous?.focus();
        returnFocus = undefined;
      }
    }
  }
</script>

<svelte:window onkeydowncapture={keyboard} />
<div class="studio-workspace" class:editing class:collapsed={editing && collapsed} data-layout={split} bind:this={root}>
  {#if editing}
    <div class="navigation">
      <button type="button" class="preview-toggle" aria-expanded={!collapsed} onclick={() => (collapsed = !collapsed)}>
        {collapsed ? 'Show preview' : 'Hide preview'}
      </button>
      <nav class="regions" aria-label="Studio navigation" bind:this={rail}>
        <div class="rail-heading">Sections</div>
        <button
          type="button"
          class="find"
          aria-label="Find properties"
          onclick={() => jump('search')}
          aria-keyshortcuts="Control+k Meta+k"
          onkeydown={navigate}
        >
          Find<kbd>Ctrl K</kbd>
        </button>
        <div class="region-list">
          <button type="button" aria-pressed={!view.category && !view.search} onclick={() => jump('filter')} onkeydown={navigate}>Overview</button>
          {#each studio.groups as group (group.name)}
            <button
              type="button"
              aria-label={'Browse ' + group.name}
              aria-pressed={view.category === group.name}
              onclick={() => jump('filter', group.name)}
              onkeydown={navigate}
            >
              <span>{group.name}</span>{#if group.count}<small>{group.count}</small>{/if}
            </button>
          {/each}
        </div>
        <div class="rail-heading">Tools</div>
        <button type="button" onkeydown={navigate} onclick={() => jump('guided')}>Guided</button>
        <button type="button" onkeydown={navigate} onclick={() => jump('presets')}>Presets</button>
        <button type="button" onkeydown={navigate} onclick={() => jump('timeline')}>Timeline</button>
        <label class="layout">
          Layout
          <select aria-label="Studio layout" bind:value={split}>
            <option>Balanced</option><option>Wide stage</option><option>Wide inspector</option>
          </select>
        </label>
      </nav>
    </div>
  {/if}
  <div class="live-panel">
    {@render viewport()}
    {#if editing && studio.track?.points.length}
      {@const track = studio.track}
      <div class="looks" role="group" aria-label="Saved appearance looks" data-observer-private>
        <button type="button" aria-label="Manage saved looks" onclick={() => jump('timeline')}>Timeline</button>
        {#each track.points as point, i}
          <button
            type="button"
            aria-label={'Preview look ' + (i + 1) + ' ' + point.label}
            aria-pressed={track.at === i}
            disabled={!track.available}
            title={track.available ? point.label : 'Enable the original body mods'}
            onclick={() => track.show(i)}
          >
            {i + 1} · {point.label}
          </button>
        {/each}
      </div>
    {/if}
  </div>
  {@render children()}
</div>

<style>
  .studio-workspace {
    --stage-share: 1.12fr;
    --inspector-share: 1fr;
    display: grid;
    grid-template-columns: minmax(0, var(--stage-share)) minmax(21rem, var(--inspector-share));
    grid-template-rows: minmax(0, 1fr);
    min-width: 0;
    min-height: 0;
    flex: 1;
    gap: 0.7rem;
  }
  .studio-workspace.editing {
    grid-template-columns: clamp(8.7rem, 11vw, 11rem) minmax(0, var(--stage-share)) minmax(21rem, var(--inspector-share));
  }
  .studio-workspace[data-layout='Wide stage'] {
    --stage-share: 1.65fr;
  }
  .studio-workspace[data-layout='Wide inspector'] {
    --stage-share: 0.75fr;
  }
  .live-panel {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    min-width: 0;
    min-height: 0;
  }
  .live-panel > :global(:first-child) {
    min-width: 0;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    align-content: start;
    scrollbar-width: thin;
  }
  .regions,
  .looks {
    display: flex;
    gap: 0.24rem;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.44rem;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    min-width: 0;
    min-height: 0;
  }
  .regions {
    flex-direction: column;
  }
  .looks {
    margin-top: 0.38rem;
  }
  .regions button,
  .looks button,
  .layout select {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: 0.32rem;
    border: 1px solid transparent;
    border-radius: 0.45rem;
    font: inherit;
    font-size: 0.82rem;
    color: inherit;
    text-align: left;
    min-height: 2.2rem;
    padding: 0.38rem 0.52rem;
    background: transparent;
    cursor: pointer;
  }
  .looks button {
    background: var(--sunken);
    white-space: nowrap;
  }
  .regions button span {
    overflow-wrap: anywhere;
  }
  .rail-heading,
  .layout {
    padding: 0.5rem 0.5rem 0.2rem;
    color: var(--muted);
    text-transform: uppercase;
    font-weight: 700;
    letter-spacing: 0.09em;
    font-size: 0.67rem;
  }
  .regions button:hover,
  .looks button:hover {
    background: var(--sunken);
    border-color: var(--line);
  }
  .regions button[aria-pressed='true'],
  .looks button[aria-pressed='true'] {
    background: color-mix(in srgb, var(--sodium) 13%, var(--sunken));
    color: var(--sodium);
    box-shadow: inset 3px 0 var(--sodium);
    font-weight: 700;
  }
  .regions .find,
  .layout select {
    border-color: var(--line);
    background: var(--sunken);
  }
  kbd,
  small {
    color: var(--muted);
    font: inherit;
    font-size: 0.71rem;
    font-variant-numeric: tabular-nums;
  }
  .layout {
    margin-top: auto;
    padding-inline: 0.15rem;
  }
  .layout select {
    margin-top: 0.3rem;
    width: 100%;
    font-weight: 400;
    letter-spacing: normal;
    color: var(--paper);
    text-transform: none;
    padding-inline: 0.2rem;
  }
  .studio-workspace :global(:focus-visible) {
    outline: 2px solid var(--sodium);
    outline-offset: 1px;
  }
  .studio-workspace :global([data-studio-scroll]) {
    scroll-padding-block: 3.6rem 0.8rem;
    scrollbar-width: thin;
    overflow-anchor: none;
  }
  .navigation {
    display: contents;
  }
  .preview-toggle {
    display: none;
  }
  .region-list {
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
    overflow: auto;
    scrollbar-width: thin;
    min-height: 5rem;
    padding: 0.1rem;
  }
  .regions .region-list {
    border-block: 1px solid var(--line);
    padding-block: 0.32rem;
  }
  @media (min-width: 961px) and (max-height: 810px) {
    .regions {
      gap: 0.15rem;
      padding: 0.3rem;
    }
    .regions button {
      min-height: 1.94rem;
      padding: 0.2rem 0.4rem;
    }
    .rail-heading,
    .layout {
      padding-block: 0.2rem;
    }
    .region-list {
      gap: 0.09rem;
    }
    .layout select {
      margin-top: 0.06rem;
    }
  }
  @media (min-width: 961px) and (max-height: 700px) {
    .rail-heading {
      display: none;
    }
    .regions button {
      font-size: 0.78rem;
      min-height: 1.8rem;
    }
    .regions .region-list {
      padding-block: 0.2rem;
    }
    .layout {
      font-size: 0;
      padding-block: 0;
    }
    .layout select {
      font-size: 0.76rem;
      min-height: 1.85rem;
    }
  }
  @media (max-width: 960px) {
    .region-list {
      display: contents;
    }
    .studio-workspace,
    .studio-workspace.editing {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      gap: 0.38rem;
    }
    .studio-workspace.editing {
      grid-template-rows: auto auto minmax(0, 1fr);
    }
    .live-panel {
      grid-row: 1;
      max-height: 36dvh;
    }
    .looks {
      padding: 0.14rem;
      margin-top: 0.12rem;
    }
    .navigation {
      grid-row: 2;
      display: flex;
      min-width: 0;
      gap: 0.22rem;
    }
    .preview-toggle {
      display: block;
      color: var(--sodium);
      border-radius: var(--r-md);
      cursor: pointer;
      background: var(--raised);
      border: 1px solid var(--line);
      font: inherit;
      line-height: 1.2;
      font-size: 0.75rem;
      flex: none;
      width: 4.25rem;
      padding: 0.22rem;
    }
    .regions {
      flex: 1;
      flex-direction: row;
      padding: 0.18rem;
      scroll-snap-type: x proximity;
    }
    .regions button {
      white-space: nowrap;
      scroll-snap-align: start;
      min-height: 2.45rem;
    }
    .rail-heading,
    .layout,
    kbd {
      display: none;
    }
  }
  /* Leave both wrists reachable below the adjustment controls on phones. */
  @media (max-width: 960px) and (min-height: 651px) {
    .live-panel:has(:global(.wardrobe .handles)),
    .live-panel:has(:global(.wardrobe .fabric)) {
      max-height: min(58dvh, 32rem);
    }
  }
  @media (max-height: 650px) and (max-width: 960px) {
    .live-panel {
      max-height: 25dvh;
    }
    .studio-workspace :global([data-studio-scroll]) {
      scroll-padding-top: 0.5rem;
    }
  }
  @media (max-width: 960px) {
    .studio-workspace.editing.collapsed {
      grid-template-rows: 0 auto minmax(0, 1fr);
    }
    .collapsed .live-panel {
      visibility: hidden;
      height: 36dvh;
    }
  }
  @media (min-width: 680px) and (max-width: 960px) and (max-height: 600px) {
    .studio-workspace,
    .studio-workspace.editing {
      grid-template-columns: minmax(0, 0.92fr) minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr);
    }
    .studio-workspace.editing {
      grid-template-rows: auto minmax(0, 1fr);
    }
    .studio-workspace.editing.collapsed {
      grid-template-columns: 0 minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
    }
    .navigation {
      grid-row: 1;
      grid-column: 1/-1;
    }
    .editing .live-panel {
      grid-row: 2;
    }
    .live-panel {
      max-height: none;
    }
    .collapsed .live-panel {
      width: 44vw;
    }
  }
</style>
