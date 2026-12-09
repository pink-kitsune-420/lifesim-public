<script lang="ts">
  import { fmtDuration, fmtHours, type ActionOption, type Place } from '@lifesim/engine';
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
    const g = session.game!;
    const me = g.player;
    const currentPlace = g.place(me.location);
    const districtsList = Object.values(g.world.districts);
    const allPlaces = Object.values(g.world.places).filter((p) => !p.tags.includes('private-npc') || p.owner === me.id || p.id === me.location);

    const cols = districtsList.length <= 1 ? 1 : districtsList.length === 2 || districtsList.length === 4 ? 2 : 3;
    const rows = Math.max(1, Math.ceil(districtsList.length / cols));
    const W = 420;
    const H = rows <= 1 ? 195 : rows === 2 ? 256 : 300;
    const padX = 10;
    const padY = 10;
    const gapX = 10;
    const gapY = 10;
    const cellW = (W - padX * 2 - gapX * (cols - 1)) / cols;
    const cellH = (H - padY * 2 - gapY * (rows - 1)) / rows;

    const districtBoxes = districtsList.map((d, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = padX + col * (cellW + gapX);
      const y = padY + row * (cellH + gapY);
      const placesHere = allPlaces.filter((p) => p.district === d.id);
      const pCols = placesHere.length <= 2 ? Math.max(1, placesHere.length) : placesHere.length <= 4 ? 2 : 3;
      const pRows = Math.max(1, Math.ceil(placesHere.length / pCols));
      const innerPadX = 8;
      const topHeader = 22;
      const slotW = (cellW - innerPadX * 2) / pCols;
      const slotH = Math.max(22, (cellH - topHeader - 6) / pRows);

      const pins = placesHere.map((pl: Place, pIdx: number) => {
        const pc = pIdx % pCols;
        const pr = Math.floor(pIdx / pCols);
        const px = x + innerPadX + (pc + 0.5) * slotW;
        const py = y + topHeader + (pr + 0.48) * slotH;
        const open = pl.hours ? g.isOpen(pl) : true;
        const present = g.presentAt(pl.id, me.id);
        const knownPeople = present.filter((c) => g.rel(me.id, c.id).flags.knowsName).map((c) => g.displayName(me.id, c.id).split(' ')[0]!);
        const options = travelByTarget.get(pl.id) ?? travelByTarget.get(pl.name.toLowerCase()) ?? [];
        const shortName = pl.name.length > 14 ? pl.name.slice(0, 12).trimEnd() + '…' : pl.name;
        return {
          place: pl,
          shortName,
          x: px,
          y: py,
          open,
          presentCount: present.length,
          knownPeople,
          isHere: pl.id === currentPlace.id,
          options,
        };
      });

      return {
        id: d.id,
        name: d.name,
        x,
        y,
        w: cellW,
        h: cellH,
        cx: x + cellW / 2,
        cy: y + cellH / 2,
        isCurrentDistrict: d.id === currentPlace.district,
        pins,
      };
    });

    const allPins = districtBoxes.flatMap((d) => d.pins);
    const activeTargetId = selectedPlaceId && allPins.some((p) => p.place.id === selectedPlaceId) ? selectedPlaceId : currentPlace.id;
    const selectedPin = allPins.find((p) => p.place.id === activeTargetId) ?? allPins[0];

    return {
      W,
      H,
      currentPlace,
      districtBoxes,
      selectedPin,
    };
  });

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
  <svg class="ext-svg" viewBox="0 0 {mapData.W} {mapData.H}" role="group" aria-label="Town exterior map">
    <rect x="0" y="0" width={mapData.W} height={mapData.H} rx="10" class="map-bg" />

    <!-- Subtle avenues linking district hubs -->
    {#each mapData.districtBoxes as d, i (d.id)}
      {#if i + 1 < mapData.districtBoxes.length}
        {@const next = mapData.districtBoxes[i + 1]!}
        <line x1={d.cx} y1={d.cy} x2={next.cx} y2={next.cy} class="avenue" />
      {/if}
    {/each}

    <!-- District zones and venue pins -->
    {#each mapData.districtBoxes as d (d.id)}
      <g class="district-zone" class:current={d.isCurrentDistrict}>
        <rect x={d.x} y={d.y} width={d.w} height={d.h} rx="8" class="dist-box" />
        <text x={d.x + 8} y={d.y + 14} class="dist-label">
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
            {#if pin.isHere}
              <circle cx={pin.x} cy={pin.y - 3} r="10.5" class="here-halo" />
            {/if}
            <circle cx={pin.x} cy={pin.y - 3} r={pin.isHere ? 6 : 4.8} class="pin-dot" />
            {#if pin.knownPeople.length > 0 && !pin.isHere}
              <circle cx={pin.x + 5} cy={pin.y - 7} r="2.2" class="known-dot" />
            {/if}
            <text x={pin.x} y={pin.y + 9} text-anchor="middle" class="pin-name">{pin.shortName}</text>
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
    gap: 0.4rem;
    min-width: 0;
  }
  .ext-svg {
    width: 100%;
    height: auto;
    display: block;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .map-bg {
    fill: #131822;
  }
  .avenue {
    stroke: rgba(152, 174, 210, 0.16);
    stroke-width: 2;
    stroke-dasharray: 4 4;
  }
  .dist-box {
    fill: rgba(255, 255, 255, 0.025);
    stroke: rgba(164, 186, 220, 0.2);
    stroke-width: 1;
  }
  .district-zone.current .dist-box {
    fill: rgba(240, 192, 100, 0.05);
    stroke: rgba(240, 192, 100, 0.45);
  }
  .dist-label {
    fill: #98a8c0;
    font-size: 8.5px;
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: uppercase;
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
    fill: rgba(240, 196, 106, 0.22);
    stroke: rgba(240, 196, 106, 0.72);
    stroke-width: 1;
  }
  .known-dot {
    fill: #7ed99b;
  }
  .pin-name {
    fill: #dce4f0;
    font-size: 7.4px;
    font-weight: 600;
    pointer-events: none;
  }
  .place-pin.closed .pin-name {
    fill: #8b97ab;
  }
  .place-pin.selected .pin-name,
  .place-pin.here .pin-name {
    fill: #f0c46a;
    font-weight: 700;
  }
  .ext-footer {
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
