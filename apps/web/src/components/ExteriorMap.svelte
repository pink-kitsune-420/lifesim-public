<script lang="ts">
  import { onDestroy } from 'svelte';
  import { fmtDuration, fmtHours, type ActionOption } from '@lifesim/engine';
  import { activeImageSource, assetStore, buildAssetCatalog, buildTownMapLayout, generateSingleAsset, resolveTownMapAsset } from '@lifesim/bundled';
  import type { ActionView } from '../lib/shortcuts';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  let {
    view,
    compact = false,
    onOpenGo,
  }: {
    view: ActionView;
    compact?: boolean;
    onOpenGo?: (from?: HTMLElement | null) => void;
  } = $props();

  let selectedPlaceId = $state<string | null>(null);
  let lastLocation = '';
  let mapTick = $state(0);
  let preferAi = $state(true);
  let mapBusy = $state(false);
  let mapError = $state<string | null>(null);
  const offAsset = assetStore.onChange(() => mapTick++);
  onDestroy(() => offAsset());

  const travelByTarget = $derived.by(() => {
    const byPlaceKey = new Map<string, ActionOption[]>();
    for (const branch of view.districts) {
      for (const child of branch.children) {
        if (child.kind !== 'leaf') continue;
        const opt = child.option;
        const keys = new Set<string>();
        if (opt.target) keys.add(opt.target);
        keys.add(child.label.toLowerCase());
        for (const k of keys) {
          const list = byPlaceKey.get(k) ?? [];
          if (!list.some((x) => x.key === opt.key)) list.push(opt);
          byPlaceKey.set(k, list);
        }
      }
    }
    return byPlaceKey;
  });

  const mapData = $derived.by(() => {
    session.version;
    mapTick;
    const g = session.game!;
    const me = g.player;
    const currentPlace = g.place(me.location);
    const layout = buildTownMapLayout(g.world, currentPlace.id);
    const mapArt = resolveTownMapAsset(g);

    const districtBoxes = layout.districts.map((d) => {
      const pins = d.pins.map((p) => {
        const pl = p.place;
        const open = pl.hours ? g.isOpen(pl) : true;
        const present = g.presentAt(pl.id, me.id);
        const knownPeople = present.filter((c) => g.rel(me.id, c.id).flags.knowsName).map((c) => g.displayName(me.id, c.id).split(' ')[0]!);
        const options = travelByTarget.get(pl.id) ?? travelByTarget.get(pl.name.toLowerCase()) ?? [];
        return {
          ...p,
          open,
          presentCount: present.length,
          knownPeople,
          isHere: pl.id === currentPlace.id,
          options,
        };
      });
      return { ...d, pins };
    });

    const allPins = districtBoxes.flatMap((d) => d.pins);
    const activeTargetId = selectedPlaceId && allPins.some((p) => p.place.id === selectedPlaceId) ? selectedPlaceId : currentPlace.id;
    const selectedPin = allPins.find((p) => p.place.id === activeTargetId) ?? allPins[0];

    return {
      layout,
      mapArt,
      W: layout.width,
      H: layout.height,
      currentPlace,
      districtBoxes,
      selectedPin,
    };
  });

  const showAiMap = $derived(mapData.mapArt.generated && preferAi);

  async function paintAiTownMap(redo = false) {
    const g = session.game;
    if (!g || mapBusy) return;
    const src = activeImageSource(g);
    if (!src) {
      ui.openPictures('map');
      return;
    }
    const entry = buildAssetCatalog(g).find((e) => e.key === mapData.mapArt.key);
    if (!entry) return;
    mapBusy = true;
    mapError = null;
    try {
      await generateSingleAsset(g, entry, {
        source: src,
        ...(redo ? { redoSeed: Math.floor(Math.random() * 1_000_000) } : {}),
      });
      preferAi = true;
      mapTick++;
    } catch (err) {
      mapError = err instanceof Error ? err.message : String(err);
    } finally {
      mapBusy = false;
    }
  }

  $effect(() => {
    const loc = mapData.currentPlace.id;
    if (loc !== lastLocation) {
      lastLocation = loc;
      selectedPlaceId = loc;
    }
  });

  function handlePinKey(e: KeyboardEvent, placeId: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      selectedPlaceId = placeId;
    }
  }

  function travel(opt: ActionOption) {
    if (!opt.enabled) return;
    ui.close();
    void session.perform(opt.key);
  }
</script>

<div class="ext-map-wrap" class:compact>
  <div class="ext-head">
    <span class="ext-world-tag">{mapData.currentPlace.name} · {session.game?.world.districts[mapData.currentPlace.district]?.name ?? ''}</span>
    <span class="ext-art-ctrl">
      {#if mapData.mapArt.generated}
        <button
          type="button"
          class="map-chip"
          class:active={showAiMap}
          aria-pressed={showAiMap}
          onclick={() => (preferAi = !preferAi)}
          title={showAiMap ? 'Switch to illustrated SVG cartography' : 'Show painted AI town map'}
        >
          {showAiMap ? 'AI' : 'SVG'}
        </button>
        <button type="button" class="map-chip" disabled={mapBusy} onclick={() => paintAiTownMap(true)} title="Re-paint AI Town Map">
          {mapBusy ? '…' : '↻'}
        </button>
      {:else}
        <button
          type="button"
          class="map-chip"
          disabled={mapBusy}
          onclick={() => paintAiTownMap(false)}
          title="Paint an AI Town Map matching this SVG layout"
        >
          {mapBusy ? 'Painting…' : 'AI Map'}
        </button>
      {/if}
    </span>
  </div>
  {#if mapError}
    <p class="ext-err" role="alert">{mapError}</p>
  {/if}

  <svg class="ext-svg" viewBox="0 0 {mapData.W} {mapData.H}" role="group" aria-label="Town exterior map">
    <!-- Illustrated pure-SVG town cartography OR img2img AI-painted map -->
    <image
      href={showAiMap ? mapData.mapArt.url : mapData.mapArt.svgUrl}
      x="0"
      y="0"
      width={mapData.W}
      height={mapData.H}
      preserveAspectRatio="none"
    />

    <!-- Interactive District Labels + Building Pins & Hotspots -->
    {#each mapData.districtBoxes as d (d.id)}
      <g class="district-zone" class:current={d.isCurrentDistrict}>
        <rect x={d.x} y={d.y} width={d.w} height={d.h} rx="10" class="dist-box" />
        <text x={d.x + 9} y={d.y + 15} class="dist-label">
          {d.name}{d.isCurrentDistrict ? ' · Now' : ''}
        </text>

        {#each d.pins as pin (pin.place.id)}
          {@const isSelected = mapData.selectedPin?.place.id === pin.place.id}
          <g
            class="place-pin"
            class:here={pin.isHere}
            class:selected={isSelected}
            class:closed={!pin.open}
            role="button"
            tabindex="0"
            aria-label="{pin.place.name} in {d.name}{pin.isHere ? ' (you are here)' : pin.open ? '' : ' (closed)'}"
            aria-pressed={isSelected}
            onclick={() => (selectedPlaceId = pin.place.id)}
            onkeydown={(e) => handlePinKey(e, pin.place.id)}
          >
            <title>{pin.place.name} · {pin.place.hours ? fmtHours(pin.place.hours) : 'Always open'}</title>
            <circle cx={pin.x} cy={pin.y - 3} r="13" fill="transparent" />
            {#if pin.isHere}
              <circle cx={pin.x} cy={pin.y - 3} r="12.5" class="here-halo" />
            {:else if isSelected}
              <circle cx={pin.x} cy={pin.y - 3} r="11" class="sel-halo" />
            {/if}
            <circle cx={pin.x} cy={pin.y - 3} r={pin.isHere ? 5.2 : 4} class="pin-dot" />
            {#if pin.knownPeople.length > 0 && !pin.isHere}
              <circle cx={pin.x + 6} cy={pin.y - 8} r="2.6" class="known-dot" />
            {/if}
            <text x={pin.x} y={pin.y + 12} text-anchor="middle" class="pin-name">{pin.shortName}</text>
          </g>
        {/each}
      </g>
    {/each}
  </svg>

  {#if mapData.selectedPin}
    {@const sel = mapData.selectedPin}
    <div class="ext-footer">
      <div class="ext-meta">
        <div class="ext-title-row">
          <strong>{sel.place.name}</strong>
          <span class="ext-hours" class:closed={!sel.open}>
            {sel.place.hours ? (sel.open ? `Open ${fmtHours(sel.place.hours)}` : `Closed (${fmtHours(sel.place.hours)})`) : 'Open'}
          </span>
        </div>
        <div class="ext-sub-row">
          <span>{session.game?.world.districts[sel.place.district]?.name ?? ''}</span>
          {#if sel.knownPeople.length > 0}
            <span>· Here: {sel.knownPeople.join(', ')}</span>
          {:else if sel.presentCount > 0}
            <span>· {sel.presentCount} {sel.presentCount === 1 ? 'person' : 'people'}</span>
          {/if}
        </div>
      </div>

      <div class="ext-actions">
        {#if sel.isHere}
          <span class="here-badge">You are here</span>
        {:else}
          {#each sel.options.slice(0, 2) as opt (opt.key)}
            <button
              type="button"
              class="travel-btn"
              class:primary={opt.enabled}
              disabled={!opt.enabled}
              title={opt.reason ?? opt.label}
              onclick={() => travel(opt)}
            >
              {opt.note || 'Go'}{opt.minutes > 0 ? ` · ${fmtDuration(opt.minutes)}` : ''}
            </button>
          {/each}
          {#if sel.options.length === 0 && onOpenGo}
            <button type="button" class="travel-btn" onclick={(e) => onOpenGo?.(e.currentTarget)}>Travel…</button>
          {/if}
        {/if}
        {#if onOpenGo}
          <button type="button" class="all-dest-btn" onclick={(e) => onOpenGo?.(e.currentTarget)}>All…</button>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .ext-map-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
    height: 100%;
    min-height: 0;
  }
  .ext-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    font-size: var(--t-xs);
    flex: none;
  }
  .ext-world-tag {
    color: var(--paper);
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ext-art-ctrl {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
    flex: none;
  }
  .map-chip {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    border-radius: 999px;
    padding: 0.1rem 0.46rem;
    font: inherit;
    font-size: 0.68rem;
    font-weight: 700;
    cursor: pointer;
    line-height: 1.2;
  }
  .map-chip:hover:enabled {
    color: var(--paper);
    border-color: var(--sodium);
  }
  .map-chip.active {
    background: var(--sodium-dim);
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .map-chip:disabled {
    opacity: 0.55;
    cursor: wait;
  }
  .ext-err {
    margin: 0;
    font-size: 0.72rem;
    color: var(--bad, #e5837d);
  }
  .ext-svg {
    width: 100%;
    height: auto;
    max-height: 236px;
    flex: 1 1 auto;
    min-height: 0;
    display: block;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: #131822;
  }
  .dist-box {
    fill: transparent;
    stroke: rgba(164, 186, 220, 0.12);
    stroke-width: 0.9;
  }
  .district-zone.current .dist-box {
    fill: rgba(240, 192, 100, 0.04);
    stroke: rgba(240, 192, 100, 0.55);
    stroke-width: 1.3;
  }
  .dist-label {
    fill: #c6d4e8;
    font-size: 8.8px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    paint-order: stroke;
    stroke: rgba(12, 16, 24, 0.9);
    stroke-width: 2.5px;
  }
  .district-zone.current .dist-label {
    fill: #f0c46a;
  }
  .place-pin {
    cursor: pointer;
    outline: none;
  }
  .pin-dot {
    fill: #8db3e2;
    stroke: #131822;
    stroke-width: 1.3;
    transition:
      transform 0.12s ease,
      fill 0.12s ease;
  }
  .place-pin.closed .pin-dot {
    fill: #667387;
  }
  .place-pin.here .pin-dot {
    fill: #f0c46a;
    stroke: #171b24;
  }
  .place-pin.selected .pin-dot {
    stroke: #ffffff;
    stroke-width: 1.8;
  }
  .here-halo {
    fill: rgba(240, 196, 106, 0.2);
    stroke: rgba(240, 196, 106, 0.85);
    stroke-width: 1.2;
  }
  .sel-halo {
    fill: rgba(141, 179, 226, 0.16);
    stroke: rgba(220, 232, 248, 0.72);
    stroke-width: 1;
  }
  .known-dot {
    fill: #7ed99b;
    stroke: #121722;
    stroke-width: 0.8;
  }
  .pin-name {
    fill: #eaf0f8;
    font-size: 7.4px;
    font-weight: 700;
    paint-order: stroke;
    stroke: rgba(12, 16, 24, 0.94);
    stroke-width: 2.6px;
    pointer-events: none;
  }
  .place-pin.closed .pin-name {
    fill: #98a4b8;
  }
  .place-pin.selected .pin-name,
  .place-pin.here .pin-name {
    fill: #f0c46a;
    font-weight: 800;
  }
  .ext-footer {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem 0.6rem;
    padding: 0.4rem 0.55rem;
    border-radius: 9px;
    background: var(--raised);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
  }
  .ext-meta {
    min-width: 0;
    display: grid;
    gap: 0.1rem;
  }
  .ext-title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.4rem;
  }
  .ext-title-row strong {
    color: var(--paper);
    font-size: var(--t-sm);
  }
  .ext-hours {
    color: var(--good);
    font-size: 0.7rem;
    font-weight: 700;
  }
  .ext-hours.closed {
    color: var(--muted);
  }
  .ext-sub-row {
    color: var(--muted);
    font-size: 0.7rem;
  }
  .ext-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
  }
  .here-badge {
    padding: 0.16rem 0.5rem;
    border-radius: 999px;
    background: var(--sodium-dim);
    border: 1px solid var(--sodium);
    color: var(--sodium);
    font-size: 0.7rem;
    font-weight: 700;
  }
  .travel-btn,
  .all-dest-btn {
    min-height: 1.95rem;
    padding: 0.18rem 0.55rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .travel-btn.primary {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .travel-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .all-dest-btn {
    color: var(--muted);
  }
</style>
