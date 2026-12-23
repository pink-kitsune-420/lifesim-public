<script lang="ts">
  import { type Snippet, tick, untrack, onDestroy } from 'svelte';
  import { placement, SLOTS, type LayoutPreset, type PanelPlacement } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { workspace as ws } from '../lib/workspace.svelte';
  import { ui } from '../lib/ui.svelte';
  import SlotPanel from './SlotPanel.svelte';
  import Stats from './Stats.svelte';
  import Pop from './Pop.svelte';

  let {
    scene,
    people,
    map,
    actions,
    modalOpen = false,
  }: { scene: Snippet; people: Snippet; map?: Snippet; actions: Snippet; modalOpen?: boolean } = $props();

  const mods = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.workspace, { viewer: g.player.id });
  });
  const defaultOpenMods = $derived(new Set(mods.filter((m) => m.defaultOpen).map((m) => m.id)));
  const titles = $derived(
    new Map([
      ['life.scene', 'Scene'],
      ['life.stats', 'Needs'],
      ['life.people', 'People here'],
      ['life.map', 'Map'],
      ['life.actions', 'Actions'],
      ...mods.map((p) => [p.id, p.title ?? p.id] as [string, string]),
    ]),
  );
  const ids = $derived([...titles.keys()]);
  const panels = $derived(ws.list(ids, defaultOpenMods));
  const presets = $derived.by(() => {
    session.version;
    return (
      session
        .game!.content.customRegistry<LayoutPreset>('layout-presets')
        ?.all()
        .filter((p) => p.version === 1 && Array.isArray(p.panels)) ?? []
    );
  });

  let preview = $state<PanelPlacement | null>(null);
  const fullBleed = $derived(ui.worldViewMode !== 'text');
  const opened = $derived(
    fullBleed ? panels.filter((p) => p.id === 'life.scene') : panels.filter((p) => p.open).map((p) => (preview?.id === p.id ? preview : p)),
  );
  const compact = $derived(!fullBleed && ui.narrow && opened.map((p) => p.id).join(',') === 'life.scene,life.people');
  const splitRail = $derived(!fullBleed && !ui.narrow && opened.length >= 2 && opened[0]?.id === 'life.scene' && opened.every((p) => !p.floating));
  const railPanels = $derived(splitRail ? opened.slice(1) : []);

  const wideThreeCol = $derived(
    splitRail && ((ws.railMode === 'adaptive' && ui.viewportWidth >= 1440) || (ws.railMode === 'wide' && ui.viewportWidth >= 1120)),
  );
  const useDeckTabs = $derived(splitRail && !wideThreeCol && (ws.railMode === 'adaptive' || ws.railMode === 'tabbed'));
  let activeDeckTab = $state<string>('life.map');

  const deckPanelIds = $derived.by(() => {
    if (!useDeckTabs) return new Set<string>();
    const idsInDeck = new Set<string>();
    for (const p of railPanels) {
      if (ws.railMode === 'tabbed') {
        if (p.id !== 'life.stats') idsInDeck.add(p.id);
      } else {
        if (p.id === 'life.map' || p.id === 'life.actions' || !['life.stats', 'life.people'].includes(p.id)) {
          idsInDeck.add(p.id);
        }
      }
    }
    return idsInDeck;
  });

  const deckPanels = $derived(railPanels.filter((p) => deckPanelIds.has(p.id)));
  const pinnedRailPanels = $derived(railPanels.filter((p) => !deckPanelIds.has(p.id)));
  const leftWidePanels = $derived(
    wideThreeCol ? railPanels.filter((p) => p.id === 'life.stats' || p.id === 'life.people' || !['life.map', 'life.actions'].includes(p.id)) : [],
  );
  const rightWidePanels = $derived(wideThreeCol ? railPanels.filter((p) => p.id === 'life.map' || p.id === 'life.actions') : []);

  $effect(() => {
    if (deckPanels.length > 0 && !deckPanels.some((p) => p.id === activeDeckTab)) {
      activeDeckTab = deckPanels[0]!.id;
    }
  });

  let name = $state('');
  let selected = $state('life.scene');
  let area: HTMLElement;
  const current = $derived(panels.find((p) => p.id === selected) ?? panels[0]!);
  let preset = $state('');
  let arranging = $state(false);

  const presetDescription = $derived(
    preset === 'default'
      ? 'Scene on the left with compact Needs, People, and Actions on the right.'
      : preset === 'reading'
        ? 'Focus on the Scene and People. Needs and Actions stay tucked away.'
        : preset === 'stats'
          ? 'Needs comes first, followed by Scene, People, and Actions.'
          : '',
  );

  $effect.pre(() => {
    const active = ui.pop?.kind === 'layout';
    const mode = ws.mode;
    untrack(() => {
      if (active) {
        ws.beginEdit(mode);
        name = '';
        preset = '';
        arranging = !!document.activeElement?.closest('.window');
      } else ws.cancelEdit();
    });
  });
  onDestroy(() => ws.cancelEdit());

  function restoreFocus() {
    tick().then(() => document.querySelector<HTMLElement>('.status-control[aria-expanded], [data-layout-opener]')?.focus());
  }

  let moved = false;
  function drag(e: PointerEvent, p: PanelPlacement, resize = false) {
    if (e.button !== 0 || !e.isPrimary || ui.narrow) return;
    const target = e.currentTarget as HTMLElement;
    const bounds = area.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    moved = false;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const x = ((ev.clientX - sx) * 100) / bounds.width;
      const y = ((ev.clientY - sy) * 100) / bounds.height;
      moved ||= Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 4;
      if (moved) preview = placement(p.id, { ...p, ...(resize ? { width: p.width + x, height: p.height + y } : { x: p.x + x, y: p.y + y }) });
    };
    const mode = ws.mode;
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (ev.type === 'pointerup' && ws.mode === mode && preview) ws.update(p.id, preview);
      preview = null;
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
      target.removeEventListener('pointermove', move);
      target.removeEventListener('lostpointercapture', end);
    };
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
    target.addEventListener('pointermove', move);
    target.addEventListener('lostpointercapture', end);
  }

  function adjust(key: 'x' | 'y' | 'width' | 'height', d: number) {
    ws.update(current.id, { [key]: current[key] + d });
  }
</script>

<div
  class="workspace"
  class:compact
  class:full-bleed={fullBleed}
  class:split={splitRail && !wideThreeCol}
  class:wide3={wideThreeCol}
  class:narrow={ui.narrow}
  inert={modalOpen}
  aria-hidden={modalOpen ? 'true' : undefined}
  bind:this={area}
>
  {#if splitRail}
    <section class="window room stage-pane" data-window="life.scene" aria-label="Scene panel">
      {@render scene()}
    </section>
    {#if wideThreeCol}
      <aside class="left-rail" aria-label="Character & People panels">
        {#each leftWidePanels as p (p.id)}
          <section
            class="window rail-section"
            class:rail-grow={p.id === 'life.people'}
            class:residents={p.id === 'life.people'}
            class:stats-pane={p.id === 'life.stats'}
            data-window={p.id}
            aria-label={titles.get(p.id) + ' panel'}
          >
            <header class="rail-head">
              <h2>{titles.get(p.id)}</h2>
              <button
                class="rail-close"
                aria-label={'Collapse ' + titles.get(p.id)}
                onclick={() => {
                  ws.update(p.id, { open: false });
                  if (p.id === 'life.stats') restoreFocus();
                  else document.querySelector<HTMLElement>('[data-layout-opener]')?.focus();
                }}
              >
                −
              </button>
            </header>
            {#if p.id === 'life.people'}
              {@render people()}
            {:else if p.id === 'life.stats'}
              <div class="body compact-body"><Stats compact /></div>
            {:else}
              {@const mod = mods.find((m) => m.id === p.id)}
              {#if mod}<div class="body"><SlotPanel panel={mod} showTitle={false} /></div>{/if}
            {/if}
          </section>
        {/each}
      </aside>
      <aside class="context-rail right-rail" aria-label="Map & Actions panels">
        {#each rightWidePanels as p (p.id)}
          <section
            class="window rail-section rail-grow"
            class:map-pane={p.id === 'life.map'}
            data-window={p.id}
            aria-label={titles.get(p.id) + ' panel'}
          >
            <header class="rail-head">
              <h2>{titles.get(p.id)}</h2>
              <button
                class="rail-close"
                aria-label={'Collapse ' + titles.get(p.id)}
                onclick={() => {
                  ws.update(p.id, { open: false });
                  document.querySelector<HTMLElement>('[data-layout-opener]')?.focus();
                }}
              >
                −
              </button>
            </header>
            {#if p.id === 'life.map'}
              <div class="map-body">{@render map?.()}</div>
            {:else if p.id === 'life.actions'}
              {@render actions()}
            {/if}
          </section>
        {/each}
        {#if rightWidePanels.length === 0}
          <div class="empty-rail-hint">
            <button type="button" class="deck-open-btn" onclick={() => ws.update('life.map', { open: true })}>Open Map</button>
            <button type="button" class="deck-open-btn" onclick={() => ws.update('life.actions', { open: true })}>Open Actions</button>
          </div>
        {/if}
      </aside>
    {:else}
      <aside class="context-rail" aria-label="Context panels">
        {#each pinnedRailPanels as p (p.id)}
          <section
            class="window rail-section"
            class:rail-grow={p.id === 'life.actions' || p.id === 'life.map'}
            class:residents={p.id === 'life.people'}
            class:stats-pane={p.id === 'life.stats'}
            class:map-pane={p.id === 'life.map'}
            data-window={p.id}
            aria-label={titles.get(p.id) + ' panel'}
          >
            <header class="rail-head">
              <h2>{titles.get(p.id)}</h2>
              <button
                class="rail-close"
                aria-label={'Collapse ' + titles.get(p.id)}
                onclick={() => {
                  ws.update(p.id, { open: false });
                  if (p.id === 'life.stats') restoreFocus();
                  else document.querySelector<HTMLElement>('[data-layout-opener]')?.focus();
                }}
              >
                −
              </button>
            </header>
            {#if p.id === 'life.people'}
              {@render people()}
            {:else if p.id === 'life.stats'}
              <div class="body compact-body"><Stats compact /></div>
            {:else if p.id === 'life.map'}
              <div class="map-body">{@render map?.()}</div>
            {:else if p.id === 'life.actions'}
              {@render actions()}
            {:else}
              {@const mod = mods.find((m) => m.id === p.id)}
              {#if mod}<div class="body"><SlotPanel panel={mod} showTitle={false} /></div>{/if}
            {/if}
          </section>
        {/each}
        {#if useDeckTabs && deckPanels.length > 0}
          {@const activeDeck = deckPanels.find((p) => p.id === activeDeckTab) ?? deckPanels[0]}
          <div class="rail-deck">
            <div class="rail-deck-tabs" role="tablist" aria-label="Right rail panels">
              {#each deckPanels as dp (dp.id)}
                <button
                  type="button"
                  role="tab"
                  class="deck-tab"
                  class:active={activeDeck?.id === dp.id}
                  aria-selected={activeDeck?.id === dp.id}
                  onclick={() => (activeDeckTab = dp.id)}
                >
                  {titles.get(dp.id)}
                </button>
              {/each}
              {#if !deckPanels.some((d) => d.id === 'life.actions') && panels.some((p) => p.id === 'life.actions')}
                <button
                  type="button"
                  class="deck-tab deck-add"
                  title="Open Actions panel in right deck"
                  onclick={() => {
                    ws.update('life.actions', { open: true });
                    activeDeckTab = 'life.actions';
                  }}
                >
                  + Actions
                </button>
              {/if}
              {#if !deckPanels.some((d) => d.id === 'life.map') && panels.some((p) => p.id === 'life.map')}
                <button
                  type="button"
                  class="deck-tab deck-add"
                  title="Open Map panel in right deck"
                  onclick={() => {
                    ws.update('life.map', { open: true });
                    activeDeckTab = 'life.map';
                  }}
                >
                  + Map
                </button>
              {/if}
            </div>
            {#if activeDeck}
              <section
                class="window rail-section rail-grow"
                class:residents={activeDeck.id === 'life.people'}
                class:map-pane={activeDeck.id === 'life.map'}
                data-window={activeDeck.id}
                aria-label={titles.get(activeDeck.id) + ' panel'}
              >
                {#if activeDeck.id === 'life.people'}
                  {@render people()}
                {:else if activeDeck.id === 'life.map'}
                  <div class="map-body">{@render map?.()}</div>
                {:else if activeDeck.id === 'life.actions'}
                  {@render actions()}
                {:else}
                  {@const mod = mods.find((m) => m.id === activeDeck.id)}
                  {#if mod}<div class="body"><SlotPanel panel={mod} showTitle={false} /></div>{/if}
                {/if}
              </section>
            {/if}
          </div>
        {/if}
      </aside>
    {/if}
  {:else}
    {#each opened as p (p.id)}
      <section
        class="window"
        class:room={p.id === 'life.scene'}
        class:residents={p.id === 'life.people'}
        class:floating={!ui.narrow && p.floating}
        data-window={p.id}
        aria-label={titles.get(p.id) + ' panel'}
        style:--x={p.x + '%'}
        style:--y={p.y + '%'}
        style:--w={p.width + '%'}
        style:--h={p.height + '%'}
      >
        {#if !compact && (p.id !== 'life.scene' || p.floating || opened.length > 1)}
          <header class="window-head">
            {#if !ui.narrow && p.floating}
              <button
                class="handle"
                title="Drag to move or use Layout controls"
                onpointerdown={(e) => drag(e, p)}
                onclick={(e) => {
                  if (moved) {
                    moved = false;
                    return;
                  }
                  selected = p.id;
                  ui.open('layout', e.currentTarget);
                }}
              >
                {titles.get(p.id)}
              </button>
            {:else}
              <h2>{titles.get(p.id)}</h2>
            {/if}
            {#if p.id !== 'life.scene'}
              <button
                aria-label={'Collapse ' + titles.get(p.id)}
                onclick={() => {
                  ws.update(p.id, { open: false });
                  if (p.id === 'life.stats') restoreFocus();
                  else document.querySelector<HTMLElement>('[data-layout-opener]')?.focus();
                }}
              >
                −
              </button>
            {/if}
          </header>
        {/if}
        {#if p.id === 'life.scene'}
          {@render scene()}
        {:else if p.id === 'life.people'}
          {@render people()}
        {:else if p.id === 'life.stats'}
          <div class="body"><Stats compact={!ui.narrow} /></div>
        {:else if p.id === 'life.map'}
          <div class="map-body">{@render map?.()}</div>
        {:else if p.id === 'life.actions'}
          {@render actions()}
        {:else}
          {@const mod = mods.find((m) => m.id === p.id)}
          {#if mod}<div class="body"><SlotPanel panel={mod} showTitle={false} /></div>{/if}
        {/if}
        {#if !ui.narrow && p.floating}
          <button
            class="resize"
            aria-label={'Resize ' + titles.get(p.id)}
            onpointerdown={(e) => drag(e, p, true)}
            onclick={(e) => {
              if (moved) {
                moved = false;
                return;
              }
              selected = p.id;
              ui.open('layout', e.currentTarget);
            }}
          >
            ↘
          </button>
        {/if}
      </section>
    {/each}
  {/if}
</div>

{#if ui.pop?.kind === 'stats'}<Pop title="Needs & Vitals"><Stats showStates showVitals /></Pop>{/if}

{#if ui.pop?.kind === 'layout'}
  <Pop title="Layout" wide>
    <div class="editor panel-controls">
      <div class="switcher" role="group" aria-label="Layout tools">
        <button aria-pressed={!arranging} onclick={() => (arranging = false)}>Choose a preset</button>
        <button aria-pressed={arranging} onclick={() => (arranging = true)}>Arrange panels</button>
      </div>
      {#if !arranging}
        <label>
          Preset
          <select
            value={preset}
            onchange={(e) => {
              const v = e.currentTarget.value;
              preset = v;
              if (v === 'reading') ws.reading();
              else if (v === 'default') ws.restore();
              else if (v === 'stats') ws.statsFirst();
              else if (v.startsWith('user:')) {
                ws.data.count = ws.data.counts[v.slice(5)];
                ws.apply(ws.data.saved[v.slice(5)], ws.data.placements[v.slice(5)]);
              } else {
                const p = presets.find((p) => p.id === v);
                if (p) ws.apply(p.panels, p.activities);
              }
            }}
          >
            <option disabled value="">Choose a layout</option>
            <option value="default">Default</option>
            <option value="reading">Reading</option>
            <option value="stats">Needs focused</option>
            {#each presets as p}<option value={p.id}>{p.label}</option>{/each}
            {#each Object.keys(ws.data.saved) as n}<option value={'user:' + n}>{n}</option>{/each}
          </select>
        </label>
        {#if preset}<p class="description">{presetDescription || 'Visible panels: ' + opened.map((p) => titles.get(p.id)).join(', ')}</p>{/if}
        <label>
          Action bar shortcuts
          <select value={String(ws.data.count ?? 'auto')} onchange={(e) => ws.setShortcutCount(e.currentTarget.value)}>
            <option value="auto">Automatic ({ui.autoShortcutCount})</option>
            <option value="0">All actions only</option>
            {#each [1, 2, 3, 4, 5, 6] as count}<option value={String(count)}>{count}</option>{/each}
          </select>
        </label>
        <label>
          Shared activities
          <select value={ws.data.preference ?? 'preset'} onchange={(e) => ws.setActivities(e.currentTarget.value)}>
            <option value="preset">Automatic ({ws.data.suggestion ?? 'dock'})</option>
            <option value="dock">Action bar</option>
            <option value="scene">Scene</option>
          </select>
        </label>
        {#if !ui.narrow}
          <label>
            Desktop rail mode
            <select value={ws.railMode} onchange={(e) => ws.setRailMode(e.currentTarget.value)}>
              <option value="adaptive">Adaptive (Tabbed on laptop, 3-Column on wide)</option>
              <option value="tabbed">Tabbed right deck (Map | Actions | People)</option>
              <option value="stacked">Stacked right column</option>
              <option value="wide">Wide 3-column workspace</option>
            </select>
          </label>
        {/if}
      {:else}
        <div>
          <label>
            Panel
            <select bind:value={selected}>
              {#each panels as p}<option value={p.id}>{titles.get(p.id)}</option>{/each}
            </select>
          </label>
        </div>
        <div class="tools">
          {#if current.id !== 'life.scene'}
            <button onclick={() => ws.update(current.id, { open: !current.open })}>
              {current.open ? 'Collapse' : 'Reopen'}
              {titles.get(current.id)}
            </button>
          {/if}
          <button disabled={panels[0]?.id === current.id} onclick={() => ws.move(current.id, -1, ids)}>Earlier</button>
          <button disabled={panels.at(-1)?.id === current.id} onclick={() => ws.move(current.id, 1, ids)}>Later</button>
          {#if !ui.narrow}
            <button onclick={() => ws.update(current.id, { floating: !current.floating, open: true })}>
              {current.floating ? 'Dock' : 'Float'}
              {titles.get(current.id)}
            </button>
          {/if}
        </div>
        {#if !ui.narrow && current.floating}
          <details>
            <summary>Position and size</summary>
            <div class="tools">
              {#each [['Left', 'x', -5], ['Right', 'x', 5], ['Up', 'y', -5], ['Down', 'y', 5], ['Wider', 'width', 5], ['Narrower', 'width', -5], ['Taller', 'height', 5], ['Shorter', 'height', -5]] as a}
                <button onclick={() => adjust(a[1] as 'x' | 'y' | 'width' | 'height', Number(a[2]))}>{a[0]}</button>
              {/each}
            </div>
          </details>
        {/if}
        {#if !ui.narrow}<div><button onclick={() => ws.pack(ids)}>Pack windows</button></div>{/if}
      {/if}
      <p class="description" aria-live="polite">Visible order · {opened.map((p) => titles.get(p.id)).join(' → ') || 'All panels closed'}</p>
      <form
        onsubmit={(e) => {
          e.preventDefault();
          ws.save(name);
          name = '';
        }}
      >
        <label>Personal layout name <input bind:value={name} maxlength="60" /></label>
        <button disabled={!name.trim()}>Save layout</button>
      </form>
      <div class="decisions">
        <button
          class="restore"
          onclick={() => {
            ws.restore();
            preset = 'default';
          }}
        >
          Restore defaults
        </button>
        <span>{ui.narrow ? 'Phone' : 'Desktop'} preview</span>
        <button
          onclick={() => {
            ws.cancelEdit();
            ui.close();
          }}
        >
          Cancel
        </button>
        <button
          class="primary"
          onclick={() => {
            ws.commitEdit();
            ui.close();
          }}
        >
          Apply
        </button>
      </div>
    </div>
  </Pop>
{/if}

<style>
  .workspace {
    position: relative;
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: flex;
    gap: 1px;
    background: var(--line);
    overflow: hidden;
    transition: opacity 0.14s ease;
  }
  .workspace[inert] {
    opacity: 0.35;
  }
  .workspace.full-bleed {
    overflow: hidden;
  }
  .workspace.full-bleed > .window.room {
    flex: 1 1 100%;
    min-width: 0;
    min-height: 0;
    max-height: none;
    width: 100%;
    height: 100%;
  }
  .workspace.split {
    display: grid;
    width: 100%;
    max-width: 100%;
    grid-template-columns: minmax(0, 1.55fr) minmax(min(21rem, 42vw), 1fr);
    gap: 1px;
  }
  .workspace.wide3 {
    display: grid;
    width: 100%;
    max-width: 100%;
    grid-template-columns: minmax(15.5rem, 19.5rem) minmax(0, 1.6fr) minmax(19rem, 24.5rem);
    grid-template-areas: 'left center right';
    gap: 1px;
  }
  .workspace.wide3 > .stage-pane {
    grid-area: center;
  }
  .workspace.wide3 > .left-rail {
    grid-area: left;
    background: var(--asphalt);
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .workspace.wide3 > .right-rail {
    grid-area: right;
  }
  .rail-deck {
    flex: 1 1 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .rail-deck-tabs {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.28rem 0.55rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .deck-tab {
    flex: 0 0 auto;
    min-height: 1.85rem;
    padding: 0.15rem 0.6rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .deck-tab.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .deck-tab.deck-add {
    border-style: dashed;
    background: transparent;
  }
  .empty-rail-hint {
    display: flex;
    gap: 0.5rem;
    padding: 1rem;
    justify-content: center;
    flex-wrap: wrap;
  }
  .deck-open-btn {
    min-height: 2.2rem;
    padding: 0.35rem 0.75rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 700;
  }
  .stage-pane {
    overflow: hidden;
  }
  .context-rail {
    background: var(--asphalt);
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .rail-section {
    flex: none;
    border-bottom: 1px solid var(--line);
    overflow: hidden;
  }
  .rail-section:last-child {
    border-bottom: 0;
  }
  .rail-section.rail-grow {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .rail-section.residents {
    max-height: 11rem;
    overflow-y: auto;
  }
  .rail-head {
    flex: none;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.3rem 0.75rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
  }
  .rail-head h2 {
    margin: 0;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    font-family: var(--ui);
  }
  .rail-close {
    background: transparent;
    border: 0;
    color: var(--muted);
    width: 1.5rem;
    height: 1.5rem;
    border-radius: var(--r-sm);
    font-size: 0.95rem;
    line-height: 1;
  }
  .rail-close:hover {
    background: var(--raised);
    color: var(--paper);
  }
  .compact-body {
    padding: 0.45rem 0.6rem;
  }
  .window {
    background: var(--asphalt);
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: auto;
  }
  .context-rail .rail-section {
    flex: 0 0 auto;
    overflow: hidden;
  }
  .context-rail .rail-section.rail-grow {
    flex: 1 1 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .context-rail .rail-section.residents {
    max-height: 11rem;
    overflow-y: auto;
  }
  .map-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 0.45rem 0.6rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .window.room {
    flex: 2.2;
  }
  .window-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.35rem 0.85rem;
    border-bottom: 1px solid var(--line);
  }
  .window-head h2,
  .handle {
    margin: 0;
    font-size: var(--t-sm);
    font-family: var(--ui);
  }
  .window-head button,
  .resize {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 0.35rem;
    color: var(--paper);
    min-width: 2rem;
    min-height: 2rem;
  }
  .body {
    overflow: auto;
    padding: 0.85rem;
  }
  .window.floating {
    position: absolute;
    left: var(--x);
    top: var(--y);
    width: var(--w);
    height: var(--h);
    z-index: var(--z-float);
    border: 1px solid var(--muted);
    border-radius: 0.5rem;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.4);
  }
  .floating:focus-within {
    z-index: calc(var(--z-float) + 1);
  }
  .handle {
    touch-action: none;
    cursor: move;
    flex: 1;
    text-align: left;
  }
  .resize {
    position: absolute;
    right: 0;
    bottom: 0;
    cursor: nwse-resize;
    touch-action: none;
  }
  .narrow {
    flex-direction: column;
    overflow-y: auto;
  }
  .narrow:not(.compact):not(.full-bleed) .window {
    flex: none;
    max-height: 68%;
    min-height: 4rem;
  }
  .narrow:not(.compact):not(.full-bleed) .room {
    min-height: min(22rem, 66%);
  }
  .compact {
    display: flex;
    gap: 0;
    background: var(--asphalt);
  }
  .compact .window,
  .compact :global(.scene) {
    display: contents;
  }
  .compact :global(.backdrop-shell),
  .compact :global(figure.backdrop) {
    order: 0;
  }
  .compact :global(.people) {
    order: 1;
  }
  .compact :global(.story) {
    order: 2;
  }
  .description {
    margin: 0;
  }
  .description,
  .decisions span {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .switcher {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
  }
  .switcher button[aria-pressed='true'] {
    color: var(--sodium);
    border-color: var(--sodium);
  }
  .decisions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
    flex-wrap: wrap;
    position: sticky;
    bottom: 0;
    padding: 0.5rem 0;
    background: var(--raised);
    border-top: 1px solid var(--line);
  }
  .decisions span {
    margin-right: auto;
  }
  .decisions button.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
  }
  .editor {
    display: grid;
    gap: 0.9rem;
  }
  .editor label {
    display: grid;
    gap: 0.25rem;
    font-weight: 600;
  }
  .editor form {
    border-top: 1px solid var(--line);
    padding-top: 0.75rem;
    align-items: end;
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .editor form label {
    flex: 1;
    min-width: 8rem;
  }
  .editor input {
    width: 100%;
    min-width: 0;
  }
  .editor .restore {
    background: none;
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .editor :is(input, select) {
    max-width: 100%;
    padding: 0.4rem 0.6rem;
    min-height: 2.5rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
    color: var(--paper);
  }
  @media (max-width: 460px) {
    .decisions span {
      display: none;
    }
    .decisions .restore {
      margin-right: auto;
    }
  }
  summary {
    cursor: pointer;
    padding-block: 0.5rem;
  }
</style>
