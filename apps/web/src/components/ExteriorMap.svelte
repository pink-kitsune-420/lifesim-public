<script lang="ts">
  import { METRES_PER_UNIT } from '../lib/world/open-world';
  import { streetPosition } from '../lib/world/world-controller';
  import { onDestroy, untrack } from 'svelte';
  import { fmtDuration, fmtHours, money, type ActionOption } from '@lifesim/engine';
  import {
    WORLD_CHUNK_SIZE,
    activeImageSource,
    assetStore,
    atlasTravelStateOf,
    buildAssetCatalog,
    discoveredLandmarksOf,
    estimateRouteTrip,
    generateSingleAsset,
    groundAt,
    housesOf,
    macroStateOf,
    regionChainForDistrict,
    resolveAtlas,
    resolveChunkMapAsset,
    resolveWorldProfile,
    routesFromRegion,
    travelBetweenRegions,
    worldMapChunkDb,
    type WorldMapChunk,
  } from '@lifesim/bundled';
  import type { ActionView } from '../lib/shortcuts';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { collectLivingMapPins, LIVING_PIN_FILTERS, type LivingPinCategory } from '../lib/world/living-map-pois';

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
  let expanded = $state(false);
  let pinFilter = $state<LivingPinCategory>('all');
  let ledgerOpen = $state(true);
  let atlasOpen = $state(false);
  let atlasNotice = $state('');
  let atlasNoticeTone = $state<'ok' | 'err'>('ok');

  // Pannable / zoomable infinite-world camera state (in world units, where each chunk is 512×512)
  let vpEl = $state<HTMLDivElement | null>(null);
  let vpW = $state(420);
  let vpH = $state(240);
  let camX = $state(256);
  let camY = $state(220);
  let zoom = $state(untrack(() => (compact ? 0.8 : 0.94)));

  let dragState: {
    id: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
    captured: boolean;
    targetEl: SVGSVGElement | null;
  } | null = null;
  let dragging = $state(false);
  let suppressClickUntil = 0;

  const offAsset = assetStore.onChange(() => mapTick++);
  onDestroy(() => offAsset());

  $effect(() => {
    const el = vpEl;
    if (!el) return;
    const syncSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width >= 80 && r.height >= 80) {
        vpW = r.width;
        vpH = r.height;
      }
    };
    syncSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  });

  const MIN_ZOOM = 0.42;
  const MAX_ZOOM = 2.25;
  const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));

  const viewW = $derived(Math.max(160, vpW / zoom));
  const viewH = $derived(Math.max(110, vpH / zoom));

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

  // Where the player is standing, when they're out on the street rather than inside a venue.
  let street = $state.raw<ReturnType<typeof streetPosition>>(null);
  $effect(() => {
    const read = () => {
      const g = session.game;
      const at = g ? streetPosition(g) : null;
      if (at?.x !== street?.x || at?.z !== street?.z || at?.yawRad !== street?.yawRad) street = at;
    };
    untrack(read);
    const timer = setInterval(read, 250);
    return () => clearInterval(timer);
  });

  const worldMeta = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const currentPlace = g.place(me.location);
    const curated = worldMapChunkDb.curatedChunks(g.world, groundAt(g.world));
    const allDistricts = curated.map((ch) => ({
      id: ch.districtId ?? ch.key,
      name: ch.title,
      cx: ch.cx * WORLD_CHUNK_SIZE + WORLD_CHUNK_SIZE / 2,
      cy: ch.cy * WORLD_CHUNK_SIZE + WORLD_CHUNK_SIZE / 2,
      isCurrent: ch.districtId === currentPlace.district,
    }));
    return { g, me, currentPlace, curated, allDistricts };
  });

  // Recenter smoothly onto current venue when traveling between locations
  $effect(() => {
    const { g, currentPlace } = worldMeta;
    const loc = currentPlace.id;
    if (loc !== lastLocation) {
      lastLocation = loc;
      selectedPlaceId = loc;
      const coords = worldMapChunkDb.placeWorldCoords(g.world, loc) ?? worldMapChunkDb.districtWorldCoords(g.world, currentPlace.district);
      if (coords) {
        camX = coords.x;
        camY = Math.min(coords.y + 18, Math.floor(coords.y / WORLD_CHUNK_SIZE) * WORLD_CHUNK_SIZE + 270);
      }
    }
  });

  const viewportData = $derived.by(() => {
    mapTick;
    const { g, me, currentPlace, curated } = worldMeta;
    const minX = camX - viewW / 2;
    const maxX = camX + viewW / 2;
    const minY = camY - viewH / 2;
    const maxY = camY + viewH / 2;

    const streamed = worldMapChunkDb.queryViewport(g.world, minX - 128, minY - 128, maxX + 128, maxY + 128);
    // Keep all curated city chunks in DOM so all local venues stay keyboard/screen-reader/test reachable at any zoom
    const byKey = new Map<string, WorldMapChunk>();
    for (const ch of streamed) byKey.set(ch.key, ch);
    for (const ch of curated) byKey.set(ch.key, ch);

    const renderedChunks = [...byKey.values()].map((ch) => {
      const art = resolveChunkMapAsset(ch, worldMapChunkDb.power(g.world), worldMapChunkDb.water(g.world), Object.values(housesOf(g.world)));
      const wx = ch.cx * WORLD_CHUNK_SIZE;
      const wy = ch.cy * WORLD_CHUNK_SIZE;
      const pins = ch.plots.map((pl) => {
        const placeObj = g.world.places[pl.placeId]!;
        const open = placeObj?.hours ? g.isOpen(placeObj) : true;
        const present = g.presentAt(pl.placeId, me.id);
        const knownPeople = present.filter((c) => g.rel(me.id, c.id).flags.knowsName).map((c) => g.displayName(me.id, c.id).split(' ')[0]!);
        const options = travelByTarget.get(pl.placeId) ?? travelByTarget.get(pl.name.toLowerCase()) ?? [];
        return {
          ...pl,
          place: placeObj,
          wx: wx + pl.x,
          wy: wy + pl.y,
          open,
          presentCount: present.length,
          knownPeople,
          isHere: pl.placeId === currentPlace.id,
          options,
        };
      });
      const discovered = discoveredLandmarksOf(g.world);
      const landmarkPins = ch.landmarks
        .filter((lm) => !!lm.landmarkId)
        .map((lm) => ({
          id: lm.landmarkId!,
          label: lm.label ?? lm.landmarkId!,
          kind: lm.landmarkKind ?? 'impact-crater',
          wx: wx + lm.x,
          wy: wy + lm.y,
          discovered: !!discovered[lm.landmarkId!],
        }));
      return { chunk: ch, wx, wy, art, pins, landmarkPins };
    });

    const allPins = renderedChunks.flatMap((c) => c.pins).filter((p) => !!p.place);
    const activeTargetId = selectedPlaceId && allPins.some((p) => p.placeId === selectedPlaceId) ? selectedPlaceId : currentPlace.id;
    const selectedPin = allPins.find((p) => p.placeId === activeTargetId) ?? allPins[0];

    const centerCx = Math.floor(camX / WORLD_CHUNK_SIZE);
    const centerCy = Math.floor(camY / WORLD_CHUNK_SIZE);
    const centerChunk = worldMapChunkDb.getChunk(g.world, centerCx, centerCy);
    const centerArt = resolveChunkMapAsset(
      centerChunk,
      worldMapChunkDb.power(g.world),
      worldMapChunkDb.water(g.world),
      Object.values(housesOf(g.world)),
    );

    return {
      renderedChunks,
      selectedPin,
      centerChunk,
      centerArt,
    };
  });

  const showAiMap = $derived(viewportData.centerArt.generated && preferAi);
  const invScale = $derived(Math.max(0.56, Math.min(1.85, 1 / zoom)));
  const livingPins = $derived.by(() => {
    session.version;
    return collectLivingMapPins(worldMeta.g);
  });
  const filteredLivingPins = $derived(pinFilter === 'all' ? livingPins : livingPins.filter((p) => p.category === pinFilter));

  const atlasInfo = $derived.by(() => {
    session.version;
    const { g, currentPlace } = worldMeta;
    const atlas = resolveAtlas(g);
    const chain = regionChainForDistrict(g, currentPlace.district);
    const settlement = chain.at(-1) ?? null;
    const travel = atlasTravelStateOf(g.world);
    const activeNode = (travel.currentRegionId && atlas.nodes[travel.currentRegionId]) || settlement;
    const homeNode = (travel.homeRegionId && atlas.nodes[travel.homeRegionId]) || settlement;
    const profile = resolveWorldProfile(g, currentPlace.district);
    const hudSymbol = money(0).replace(/[\d.,\s-]/g, '') || '';
    const regCur = g.content.customRegistry<{ id: string; label?: string; symbol?: string }>('currencies')?.all()[0];
    const fallbackName = settlement?.currencyId ?? profile.vocabulary.currencyName;
    const currencyLabel =
      regCur?.symbol ?? regCur?.label ?? (profile.eraFamily === 'modern' && hudSymbol && fallbackName === 'credits' ? hudSymbol : fallbackName);
    const macro = settlement ? macroStateOf(g, settlement.id) : null;
    const routes = settlement
      ? routesFromRegion(g, settlement.id).map((rt) => {
          const neighborId = rt.from === settlement.id ? rt.to : rt.from;
          const neighbor = atlas.nodes[neighborId] ?? null;
          const neighborMacro = neighbor ? macroStateOf(g, neighbor.id) : null;
          const isActive = macro ? macro.activeRouteIds.includes(rt.id) : rt.active !== false;
          const playableDistrictId = neighbor?.districtIds?.find((did) => !!g.world.districts[did]) ?? null;
          const estimate = neighbor ? estimateRouteTrip(g, settlement.id, neighbor.id) : null;
          return { rt, neighbor, neighborMacro, isActive, playableDistrictId, estimate };
        })
      : [];
    const supplyIdx = macro?.supplyIndex ?? 60;
    const supplyWord = supplyIdx >= 72 ? 'Surplus' : supplyIdx >= 48 ? 'Balanced' : supplyIdx >= 30 ? 'Tight' : 'Shortage';
    return { chain, settlement, activeNode, homeNode, travel, currencyLabel, macro, routes, supplyWord };
  });

  function travelAtlas(targetRegionId: string, relocate: boolean) {
    session.mutate((g) => {
      const res = travelBetweenRegions(g, g.player.id, targetRegionId, { relocate, advanceTime: false });
      atlasNotice = res.notice;
      atlasNoticeTone = res.ok ? 'ok' : 'err';
      if (res.ok && res.estimate.playableTargetDistrictId) {
        jumpToDistrict(res.estimate.playableTargetDistrictId);
      }
    });
  }

  function zoomBy(factor: number, focalX = camX, focalY = camY) {
    const next = clampZoom(zoom * factor);
    if (next === zoom) return;
    const scaleRatio = zoom / next;
    camX = focalX - (focalX - camX) * scaleRatio;
    camY = focalY - (focalY - camY) * scaleRatio;
    zoom = next;
  }

  function recenter() {
    const { g, currentPlace } = worldMeta;
    const coords = worldMapChunkDb.placeWorldCoords(g.world, currentPlace.id) ?? worldMapChunkDb.districtWorldCoords(g.world, currentPlace.district);
    if (street) {
      camX = street.x / METRES_PER_UNIT;
      camY = street.z / METRES_PER_UNIT;
    } else if (coords) {
      camX = coords.x;
      camY = coords.y;
    }
    zoom = compact ? 0.8 : expanded ? 1.05 : 0.94;
  }

  function jumpToDistrict(districtId: string) {
    const pt = worldMapChunkDb.districtWorldCoords(worldMeta.g.world, districtId);
    if (!pt) return;
    camX = pt.x;
    camY = pt.y;
    if (zoom < 0.72) zoom = 0.88;
    // On a small map, step back until every place in the district is in view with its name.
    const plots = worldMeta.curated.find((ch) => ch.districtId === districtId)?.plots ?? [];
    if (!plots.length) return;
    const [xs, ys] = [plots.map((p) => p.x), plots.map((p) => p.y)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    camX = pt.cx * WORLD_CHUNK_SIZE + (left + right) / 2;
    camY = pt.cy * WORLD_CHUNK_SIZE + (top + bottom) / 2;
    zoom = clampZoom(Math.min(zoom, (vpW - 120) / Math.max(1, right - left), (vpH - 110) / Math.max(1, bottom - top)));
  }

  function selectPlot(placeId: string) {
    if (performance.now() < suppressClickUntil) return;
    selectedPlaceId = placeId;
  }

  function handlePointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    const targetSvg = e.currentTarget as SVGSVGElement;
    dragState = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: camX,
      origY: camY,
      moved: false,
      captured: false,
      targetEl: targetSvg,
    };
  }

  function handlePointerMove(e: PointerEvent) {
    if (!dragState || e.pointerId !== dragState.id) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (!dragState.moved && Math.hypot(dx, dy) > 5) {
      dragState.moved = true;
      dragging = true;
      try {
        dragState.targetEl?.setPointerCapture(e.pointerId);
        dragState.captured = true;
      } catch {
        // Ignore capture failure on synthetic pointers
      }
    }
    if (dragState.moved) {
      camX = dragState.origX - dx / zoom;
      camY = dragState.origY - dy / zoom;
    }
  }

  function handlePointerUp(e: PointerEvent) {
    if (!dragState || e.pointerId !== dragState.id) return;
    if (dragState.moved) {
      suppressClickUntil = performance.now() + 80;
    }
    if (dragState.captured) {
      try {
        dragState.targetEl?.releasePointerCapture(e.pointerId);
      } catch {
        // Already released
      }
    }
    dragState = null;
    dragging = false;
  }

  function handleWheel(e: WheelEvent) {
    e.preventDefault();
    const el = vpEl;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const normX = r.width > 0 ? (e.clientX - r.left) / r.width : 0.5;
    const normY = r.height > 0 ? (e.clientY - r.top) / r.height : 0.5;
    const worldFx = camX - viewW / 2 + normX * viewW;
    const worldFy = camY - viewH / 2 + normY * viewH;
    const factor = e.deltaY < 0 ? 1.14 : 0.88;
    zoomBy(factor, worldFx, worldFy);
  }

  function handleWindowKey(e: KeyboardEvent) {
    if (!expanded || e.key !== 'Escape') return;
    if (document.querySelector('dialog:modal') || document.querySelector('[role="dialog"][aria-modal="true"]:not(.ext-atlas-frame)')) return;
    e.preventDefault();
    e.stopPropagation();
    expanded = false;
  }

  async function paintAiChunk(redo = false) {
    const g = session.game;
    if (!g || mapBusy) return;
    const src = activeImageSource(g);
    if (!src) {
      ui.openPictures('map');
      return;
    }
    const ch = viewportData.centerChunk;
    const subject = `chunk:${ch.worldId}:${ch.cx}:${ch.cy}`;
    const entry = buildAssetCatalog(g).find((e) => e.subject === subject) ?? {
      key: viewportData.centerArt.key,
      by: 'bundled.assets',
      kind: 'map' as const,
      subject,
      label: `${ch.title} — Map Chunk (${ch.cx}, ${ch.cy})`,
      note: 'Frontier tile',
      request: {
        key: viewportData.centerArt.key,
        prompt: `strictly orthogonal top-down 2D illustrated regional cartography map tile for ${ch.title}, cozy hand-painted game map matching roads, hills, woods, and water, no text, no labels`,
        negative: 'text, labels, words, watermark, blurry, 3d perspective, isometric, people',
        seed: ch.seed,
        width: 768,
        height: 768,
      },
    };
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

  function handlePinKey(e: KeyboardEvent, placeId: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      selectedPlaceId = placeId;
    }
  }

  function travel(opt: ActionOption) {
    if (!opt.enabled) return;
    expanded = false;
    ui.close();
    void session.perform(opt.key);
  }
</script>

<svelte:window onkeydowncapture={handleWindowKey} />

<div class="ext-map-wrap" class:compact>
  {#if expanded}
    <button type="button" class="atlas-backdrop" aria-label="Close expanded map" onclick={() => (expanded = false)}></button>
  {/if}

  <div
    class="ext-atlas-frame"
    class:expanded
    role={expanded ? 'dialog' : undefined}
    aria-modal={expanded ? 'true' : undefined}
    aria-label={expanded ? 'Expanded Town Atlas' : undefined}
  >
    <div class="ext-head">
      <div class="dist-pills" role="navigation" aria-label="District jump">
        {#each worldMeta.allDistricts as d (d.id)}
          <button
            type="button"
            class="dist-pill"
            class:here={d.isCurrent}
            class:focused={viewportData.centerChunk.districtId === d.id}
            onclick={() => jumpToDistrict(d.id)}
          >
            {d.name}
          </button>
        {/each}
      </div>
      <span class="ext-art-ctrl">
        {#if viewportData.centerArt.generated}
          <button
            type="button"
            class="map-chip"
            class:active={showAiMap}
            aria-pressed={showAiMap}
            onclick={() => (preferAi = !preferAi)}
            title={showAiMap ? 'Switch to crisp illustrated SVG map' : 'Show painted AI map tile'}
          >
            {showAiMap ? 'AI' : 'SVG'}
          </button>
          <button type="button" class="map-chip" disabled={mapBusy} onclick={() => paintAiChunk(true)} title="Re-paint AI map for current chunk">
            {mapBusy ? '…' : '↻'}
          </button>
        {:else}
          <button
            type="button"
            class="map-chip"
            disabled={mapBusy}
            onclick={() => paintAiChunk(false)}
            title="Paint an AI map tile from the current chunk SVG"
          >
            {mapBusy ? 'Painting…' : 'AI Map'}
          </button>
        {/if}
        {#if expanded}
          <button type="button" class="map-chip close-exp" onclick={() => (expanded = false)}>Done</button>
        {/if}
      </span>
    </div>

    {#if mapError}
      <p class="ext-err" role="alert">{mapError}</p>
    {/if}

    {#if atlasInfo.chain.length > 0}
      <div class="atlas-bar">
        <nav class="atlas-crumb" aria-label="World hierarchy" data-testid="world-atlas-breadcrumb">
          {#each atlasInfo.chain as node, idx (node.id)}
            {#if idx > 0}<span class="atlas-sep" aria-hidden="true">›</span>{/if}
            <span class="atlas-node" class:current={idx === atlasInfo.chain.length - 1} title={node.kind}>{node.name}</span>
          {/each}
        </nav>
        <button
          type="button"
          class="map-chip atlas-toggle"
          class:active={atlasOpen}
          aria-expanded={atlasOpen}
          data-testid="world-atlas-toggle"
          onclick={() => (atlasOpen = !atlasOpen)}
        >
          {atlasOpen ? 'Hide Atlas' : `Atlas (${atlasInfo.routes.length})`}
        </button>
      </div>

      {#if atlasOpen && atlasInfo.settlement && atlasInfo.macro}
        <section class="atlas-panel" aria-label="World Atlas details" data-testid="world-atlas-panel">
          <div class="atlas-stats">
            <span class="atlas-stat"><small>Currency</small> <strong>{atlasInfo.currencyLabel}</strong></span>
            <span class="atlas-stat"><small>Tariff</small> <strong>{Math.round(atlasInfo.macro.tariffRate * 100)}%</strong></span>
            <span class="atlas-stat"><small>Supply</small> <strong>{atlasInfo.macro.supplyIndex} · {atlasInfo.supplyWord}</strong></span>
            <span class="atlas-stat"><small>Prices</small> <strong>{atlasInfo.macro.priceIndex.toFixed(2)}×</strong></span>
            <span class="atlas-stat">
              <small>Routes</small> <strong>{atlasInfo.routes.filter((r) => r.isActive).length}/{atlasInfo.routes.length}</strong>
            </span>
            {#if atlasInfo.activeNode}
              <span class="atlas-stat"><small>At</small> <strong>{atlasInfo.activeNode.name}</strong></span>
            {/if}
            {#if atlasInfo.homeNode}
              <span class="atlas-stat"><small>Home</small> <strong>{atlasInfo.homeNode.name}</strong></span>
            {/if}
          </div>
          {#if atlasNotice}
            <p class="atlas-travel-notice {atlasNoticeTone}" role="status" data-testid="atlas-travel-notice">{atlasNotice}</p>
          {/if}
          {#if atlasInfo.routes.length > 0}
            <ul class="atlas-routes">
              {#each atlasInfo.routes as entry (entry.rt.id)}
                <li class="atlas-route" class:disrupted={!entry.isActive}>
                  <div class="atlas-route-main">
                    {#if entry.playableDistrictId}
                      <button type="button" class="atlas-dest-btn" onclick={() => jumpToDistrict(entry.playableDistrictId!)}>
                        {entry.neighbor?.name ?? entry.rt.to}
                      </button>
                    {:else}
                      <strong class="atlas-dest-name">{entry.neighbor?.name ?? entry.rt.to}</strong>
                      <span class="atlas-tag">Regional</span>
                    {/if}
                    <span class="atlas-mode">{entry.rt.mode}</span>
                    <span class="atlas-status" class:open={entry.isActive}>{entry.isActive ? 'Open' : 'Disrupted'}</span>
                  </div>
                  <div class="atlas-route-meta">
                    <span>
                      {entry.rt.distanceKm} km · {fmtDuration(entry.estimate?.travelMinutes ?? entry.rt.travelMinutes)}
                      {#if entry.estimate?.ok}· {money(entry.estimate.fare)} fare{/if}
                    </span>
                    {#if entry.neighborMacro}
                      <span>Supply {entry.neighborMacro.supplyIndex} · Tariff {Math.round(entry.neighborMacro.tariffRate * 100)}%</span>
                    {/if}
                  </div>
                  {#if entry.neighbor}
                    <div class="atlas-route-actions">
                      <button
                        type="button"
                        class="atlas-act-btn"
                        data-testid="atlas-travel-btn"
                        disabled={!entry.isActive || atlasInfo.activeNode?.id === entry.neighbor.id}
                        onclick={() => travelAtlas(entry.neighbor!.id, false)}
                      >
                        {atlasInfo.activeNode?.id === entry.neighbor.id ? 'Here' : 'Travel'}
                      </button>
                      <button
                        type="button"
                        class="atlas-act-btn"
                        data-testid="atlas-relocate-btn"
                        disabled={!entry.isActive || atlasInfo.homeNode?.id === entry.neighbor.id}
                        onclick={() => travelAtlas(entry.neighbor!.id, true)}
                      >
                        {atlasInfo.homeNode?.id === entry.neighbor.id ? 'Home' : 'Relocate'}
                      </button>
                      {#if entry.estimate?.vehicleLabel}
                        <span class="atlas-veh">{entry.estimate.vehicleLabel}</span>
                      {/if}
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      {/if}
    {/if}

    <div class="living-filter-bar" role="group" aria-label="Living world map filters">
      {#each LIVING_PIN_FILTERS as f (f.id)}
        <button
          type="button"
          class="map-chip"
          class:active={pinFilter === f.id}
          onclick={() => (pinFilter = f.id)}
          style={pinFilter === f.id ? `border-color:${f.color}` : undefined}
        >
          {f.label}
        </button>
      {/each}
      <button type="button" class="map-chip" onclick={() => (ledgerOpen = !ledgerOpen)}>
        {ledgerOpen ? 'Hide Ledger' : `Town Ledger (${livingPins.length})`}
      </button>
    </div>

    {#if ledgerOpen && filteredLivingPins.length}
      <aside class="town-ledger-drawer" aria-label="Town Ledger" data-testid="town-ledger-drawer">
        {#each filteredLivingPins.slice(0, 8) as lp (lp.id)}
          <div class="ledger-row" class:urgent={lp.urgent}>
            <span class="ledger-dot" style="background:{lp.color}">{lp.glyph}</span>
            <span class="ledger-lbl"><strong>{lp.label}</strong> · {lp.detail}</span>
          </div>
        {/each}
      </aside>
    {/if}

    <div class="ext-viewport" class:dragging bind:this={vpEl}>
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <svg
        class="ext-svg"
        viewBox="{camX - viewW / 2} {camY - viewH / 2} {viewW} {viewH}"
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label="Town exterior map"
        onpointerdown={handlePointerDown}
        onpointermove={handlePointerMove}
        onpointerup={handlePointerUp}
        onpointercancel={handlePointerUp}
        onwheel={handleWheel}
      >
        <!-- Streamed Infinite-World Chunks + Per-Chunk AI Texture or Illustrated SVG Tile -->
        {#each viewportData.renderedChunks as item (item.chunk.key)}
          <image
            href={preferAi && item.art.generated ? item.art.url : item.art.svgUrl}
            x={item.wx}
            y={item.wy}
            width={WORLD_CHUNK_SIZE}
            height={WORLD_CHUNK_SIZE}
            preserveAspectRatio="none"
          />
          {#if item.chunk.curated}
            {@const isCur = item.chunk.districtId === worldMeta.currentPlace.district}
            <rect
              x={item.wx + 3}
              y={item.wy + 3}
              width={WORLD_CHUNK_SIZE - 6}
              height={WORLD_CHUNK_SIZE - 6}
              rx="14"
              fill="none"
              stroke={isCur ? 'rgba(240, 196, 106, 0.34)' : 'rgba(174, 194, 224, 0.14)'}
              stroke-width={isCur ? 2 : 1}
              pointer-events="none"
            />
            <g transform="translate({item.wx + 18}, {item.wy + 20}) scale({invScale})" pointer-events="none">
              <rect
                x="0"
                y="0"
                width={Math.min(WORLD_CHUNK_SIZE - 28, Math.max(84, item.chunk.title.length * 8.4 + (isCur ? 54 : 22)))}
                height="20"
                rx="10"
                fill="rgba(13, 18, 28, 0.88)"
                stroke={isCur ? '#f0c46a' : 'rgba(176, 198, 228, 0.36)'}
                stroke-width="1"
              />
              <text x="9" y="13.5" class="dist-pill-svg" class:current={isCur}>
                {item.chunk.title}{isCur ? ' · Now' : ''}
              </text>
            </g>
          {/if}
        {/each}

        <!-- Live Filterable Living-World Pins -->
        {#each filteredLivingPins as lp (lp.id)}
          <g class="living-pin" class:urgent={lp.urgent} transform="translate({lp.wx}, {lp.wy}) scale({invScale})" pointer-events="none">
            <circle cx="0" cy="0" r={lp.urgent ? 10.5 : 8} fill={lp.color} stroke="#0f172a" stroke-width="1.5" />
            <text x="0" y="3.2" text-anchor="middle" fill="#0f172a" font-size="9" font-weight="700">{lp.glyph}</text>
            <title>{lp.label} — {lp.detail}</title>
          </g>
        {/each}

        <!-- Explorable Surface Landmarks & History Simulator Ruins -->
        {#each viewportData.renderedChunks as item (item.chunk.key + ':landmarks')}
          {#each item.landmarkPins as lm (lm.id)}
            {@const pillW = Math.min(180, Math.max(76, lm.label.length * 6.8 + 24))}
            <g class="lm-pin" class:done={lm.discovered} transform="translate({lm.wx}, {lm.wy}) scale({invScale})" pointer-events="none">
              <circle cx="0" cy="0" r="8.5" class="lm-halo" />
              <text x="0" y="3.5" text-anchor="middle" class="lm-glyph">{lm.discovered ? '✓' : '✦'}</text>
              <rect x={-pillW / 2} y="11" width={pillW} height="15" rx="5" class="lm-pill-bg" />
              <text x="0" y="21.5" text-anchor="middle" class="lm-name">{lm.label}</text>
            </g>
          {/each}
        {/each}

        <!-- Interactive Curated Venue Pins & Readable Scale-Adaptive Badges -->
        {#each viewportData.renderedChunks as item (item.chunk.key + ':pins')}
          {#each item.pins as pin (pin.placeId)}
            {#if pin.place}
              {@const isSelected = viewportData.selectedPin?.placeId === pin.placeId}
              {@const pillW = Math.min(240, Math.max(72, pin.shortName.length * 7.2 + 18))}
              <g
                class="place-pin"
                class:here={pin.isHere}
                class:selected={isSelected}
                class:closed={!pin.open}
                role="button"
                tabindex="0"
                aria-label="{pin.name} in {item.chunk.title}{pin.isHere ? ' (you are here)' : pin.open ? '' : ' (closed)'}"
                aria-pressed={isSelected}
                onclick={() => selectPlot(pin.placeId)}
                onkeydown={(e) => handlePinKey(e, pin.placeId)}
              >
                <title>{pin.name} · {pin.place.hours ? fmtHours(pin.place.hours) : 'Always open'}</title>
                <rect x={pin.wx - 34} y={pin.wy - 22} width="68" height="44" fill="transparent" />
                {#if pin.isHere}
                  <circle cx={pin.wx} cy={pin.wy} r={16 * invScale} class="here-halo" />
                {:else if isSelected}
                  <circle cx={pin.wx} cy={pin.wy} r={13 * invScale} class="sel-halo" />
                {/if}
                <g transform="translate({pin.wx}, {pin.wy}) scale({invScale})">
                  <circle cx="0" cy="0" r={pin.isHere ? 6.5 : 5} class="pin-dot" />
                  {#if pin.knownPeople.length > 0 && !pin.isHere}
                    <circle cx="7" cy="-6" r="3.2" class="known-dot" />
                  {/if}
                  <rect x={-pillW / 2} y="9" width={pillW} height="17" rx="5" class="pin-pill-bg" />
                  <text x="0" y="20.5" text-anchor="middle" class="pin-name">{pin.shortName}</text>
                </g>
              </g>
            {/if}
          {/each}
        {/each}
        {#if street}
          <g
            transform="translate({street.x / METRES_PER_UNIT}, {street.z / METRES_PER_UNIT}) scale({invScale})"
            pointer-events="none"
            data-testid="map-street-marker"
          >
            <title>{street.riding ? `You, on the ${street.riding.toLowerCase()}` : 'You, on foot'}</title>
            <circle r="13" fill="rgba(240, 196, 106, 0.25)" />
            <path
              d="M0 9 L6 -6 L0 -3 L-6 -6 Z"
              transform="rotate({(-street.yawRad * 180) / Math.PI})"
              fill="#f0c46a"
              stroke="#14161d"
              stroke-width="1.5"
            />
          </g>
        {/if}
      </svg>

      <!-- Chunk Coordinate HUD & Camera Controls -->
      <div class="chunk-hud" title="Active world chunk in infinite atlas">
        {viewportData.centerChunk.title} · ({viewportData.centerChunk.cx}, {viewportData.centerChunk.cy})
      </div>
      <div class="cam-controls" role="toolbar" aria-label="Map camera controls">
        <button type="button" class="cam-btn" aria-label="Zoom in" onclick={() => zoomBy(1.22)}>+</button>
        <button type="button" class="cam-btn" aria-label="Zoom out" onclick={() => zoomBy(0.82)}>−</button>
        <button type="button" class="cam-btn" aria-label="Recenter map" title="Center on your location" onclick={recenter}>⌖</button>
        <button
          type="button"
          class="cam-btn"
          aria-label={expanded ? 'Close expanded map' : 'Expand map'}
          title={expanded ? 'Exit full atlas view' : 'Expand interactive world atlas'}
          onclick={() => (expanded = !expanded)}
        >
          {expanded ? '✕' : '⛶'}
        </button>
      </div>
    </div>

    {#if viewportData.selectedPin}
      {@const sel = viewportData.selectedPin}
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
</div>

<style>
  .ext-map-wrap {
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
    min-height: 0;
  }
  .atlas-backdrop {
    position: fixed;
    inset: 0;
    z-index: calc(var(--z-pop) - 1);
    background: var(--scrim);
    border: none;
    cursor: pointer;
  }
  .ext-atlas-frame {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
    height: 100%;
    min-height: 0;
  }
  .ext-atlas-frame.expanded {
    position: fixed;
    inset: 1.4rem;
    z-index: var(--z-pop);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    padding: 0.75rem;
    box-shadow: var(--shadow-modal);
  }
  .ext-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    font-size: var(--t-xs);
    flex: none;
  }
  .dist-pills {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 0.25rem;
    min-width: 0;
  }
  .dist-pills::-webkit-scrollbar {
    display: none;
  }
  .dist-pill {
    flex: 0 0 auto;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    border-radius: 999px;
    padding: 0.14rem 0.5rem;
    font: inherit;
    font-size: 0.68rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .dist-pill:hover {
    color: var(--paper);
    border-color: var(--sodium);
  }
  .dist-pill.here {
    color: var(--sodium);
    border-color: rgba(240, 192, 100, 0.5);
  }
  .dist-pill.focused {
    background: var(--sodium-dim);
    color: var(--paper);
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
  .close-exp {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .ext-err {
    margin: 0;
    font-size: 0.72rem;
    color: var(--bad);
  }
  .atlas-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    padding: 0.22rem 0.45rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
    font-size: 0.7rem;
    min-width: 0;
    flex: none;
  }
  .atlas-crumb {
    display: flex;
    align-items: center;
    gap: 0.28rem;
    overflow-x: auto;
    scrollbar-width: none;
    white-space: nowrap;
    min-width: 0;
    color: var(--muted);
  }
  .atlas-crumb::-webkit-scrollbar {
    display: none;
  }
  .atlas-sep {
    opacity: 0.55;
  }
  .atlas-node.current {
    color: var(--sodium);
    font-weight: 700;
  }
  .atlas-toggle {
    flex: 0 0 auto;
    white-space: nowrap;
  }
  .atlas-panel {
    display: grid;
    gap: 0.35rem;
    padding: 0.45rem 0.55rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--raised);
    font-size: 0.72rem;
    flex: none;
  }
  .atlas-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 0.28rem 0.75rem;
    color: var(--paper);
  }
  .atlas-stat small {
    color: var(--muted);
    font-size: 0.66rem;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .atlas-routes {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12.5rem, 1fr));
    gap: 0.3rem;
  }
  .atlas-route {
    display: grid;
    gap: 0.14rem;
    padding: 0.32rem 0.45rem;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .atlas-route.disrupted {
    border-color: rgba(248, 113, 113, 0.55);
  }
  .atlas-route-main {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.28rem;
  }
  .atlas-dest-btn {
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--sodium);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .atlas-dest-name {
    color: var(--paper);
  }
  .atlas-tag,
  .atlas-mode,
  .atlas-status {
    padding: 0.06rem 0.34rem;
    border-radius: 999px;
    font-size: 0.62rem;
    font-weight: 700;
    border: 1px solid var(--line);
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.02em;
  }
  .atlas-status.open {
    color: #86efac;
    border-color: rgba(134, 239, 172, 0.42);
  }
  .atlas-route.disrupted .atlas-status {
    color: #fca5a5;
    border-color: rgba(252, 165, 165, 0.42);
  }
  .atlas-route-meta {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.2rem 0.5rem;
    color: var(--muted);
    font-size: 0.66rem;
  }
  .atlas-travel-notice {
    margin: 0.2rem 0 0;
    padding: 0.25rem 0.45rem;
    border-radius: 6px;
    font-size: 0.7rem;
    background: rgba(0, 0, 0, 0.24);
  }
  .atlas-travel-notice.ok {
    color: #86efac;
  }
  .atlas-travel-notice.err {
    color: #fca5a5;
  }
  .atlas-route-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    margin-top: 0.15rem;
  }
  .atlas-act-btn {
    padding: 0.14rem 0.48rem;
    font-size: 0.66rem;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.08);
    color: inherit;
    cursor: pointer;
  }
  .atlas-act-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .atlas-veh {
    font-size: 0.64rem;
    color: var(--muted);
    margin-left: auto;
  }
  .ext-viewport {
    position: relative;
    flex: 1 1 auto;
    min-height: 12.5rem;
    width: 100%;
    overflow: hidden;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--stage-bg);
    touch-action: none;
    cursor: grab;
    user-select: none;
  }
  .ext-atlas-frame.expanded .ext-viewport {
    min-height: 24rem;
  }
  .ext-viewport.dragging {
    cursor: grabbing;
  }
  .ext-svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .chunk-hud {
    position: absolute;
    left: 0.45rem;
    bottom: 0.45rem;
    padding: 0.14rem 0.48rem;
    border-radius: 999px;
    background: rgba(13, 18, 28, 0.86);
    border: 1px solid rgba(176, 198, 228, 0.25);
    color: var(--muted);
    font-size: 0.66rem;
    font-weight: 700;
    pointer-events: none;
  }
  .cam-controls {
    position: absolute;
    top: 0.42rem;
    right: 0.42rem;
    display: inline-flex;
    gap: 0.2rem;
  }
  .cam-btn {
    width: 1.75rem;
    height: 1.75rem;
    display: grid;
    place-items: center;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: color-mix(in srgb, var(--stage-bg) 88%, transparent);
    color: var(--paper);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
    line-height: 1;
  }
  .cam-btn:hover {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .dist-pill-svg {
    fill: #c6d4e8;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .dist-pill-svg.current {
    fill: #f0c46a;
  }
  .place-pin {
    cursor: pointer;
    outline: none;
  }
  .pin-dot {
    fill: #8db3e2;
    stroke: #131822;
    stroke-width: 1.4;
  }
  .place-pin.closed .pin-dot {
    fill: #6c798f;
  }
  .place-pin.here .pin-dot {
    fill: #f0c46a;
    stroke: var(--stage-bg);
  }
  .place-pin.selected .pin-dot {
    stroke: #ffffff;
    stroke-width: 2;
  }
  .here-halo {
    fill: rgba(240, 196, 106, 0.22);
    stroke: rgba(240, 196, 106, 0.88);
    stroke-width: 1.4;
  }
  .sel-halo {
    fill: rgba(141, 179, 226, 0.18);
    stroke: rgba(220, 232, 248, 0.76);
    stroke-width: 1.2;
  }
  .known-dot {
    fill: #7ed99b;
    stroke: #121722;
    stroke-width: 0.9;
  }
  .pin-pill-bg {
    fill: rgba(13, 18, 28, 0.88);
    stroke: rgba(166, 188, 218, 0.28);
    stroke-width: 0.9;
  }
  .place-pin.selected .pin-pill-bg,
  .place-pin.here .pin-pill-bg {
    stroke: rgba(240, 196, 106, 0.72);
    fill: rgba(18, 22, 32, 0.95);
  }
  .pin-name {
    fill: var(--paper);
    font-size: 9.8px;
    font-weight: 700;
    pointer-events: none;
  }
  .place-pin.closed .pin-name {
    fill: var(--muted);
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
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .travel-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .all-dest-btn {
    color: var(--muted);
  }
  .lm-halo {
    fill: rgba(24, 34, 52, 0.9);
    stroke: #7ee8ff;
    stroke-width: 1.5;
  }
  .lm-pin.done .lm-halo {
    stroke: #6ce09f;
  }
  .lm-glyph {
    fill: #a8f4ff;
    font-size: 9px;
    font-weight: 700;
  }
  .lm-pin.done .lm-glyph {
    fill: #8ff0b8;
  }
  .lm-pill-bg {
    fill: rgba(11, 18, 30, 0.88);
    stroke: rgba(126, 232, 255, 0.45);
    stroke-width: 0.9;
  }
  .lm-pin.done .lm-pill-bg {
    stroke: rgba(108, 224, 159, 0.45);
  }
  .lm-name {
    fill: #ddf6ff;
    font-size: 8.2px;
    font-weight: 600;
  }
  .lm-pin.done .lm-name {
    fill: #c6f5d9;
  }
  .living-filter-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    padding: 0.2rem 0;
  }
  .town-ledger-drawer {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 0.25rem;
    padding: 0.35rem 0.5rem;
    margin-bottom: 0.25rem;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: rgba(15, 23, 42, 0.88);
    font-size: 0.72rem;
  }
  .ledger-row {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  .ledger-row.urgent {
    color: #fecaca;
  }
  .ledger-dot {
    display: inline-grid;
    place-items: center;
    width: 1.15rem;
    height: 1.15rem;
    border-radius: 999px;
    color: #0f172a;
    font-weight: 700;
    font-size: 0.65rem;
    flex-shrink: 0;
  }
  @media (max-width: 860px) {
    .cam-btn {
      width: 2.5rem;
      height: 2.5rem;
      font-size: 1rem;
    }
    .atlas-toggle,
    .atlas-dest-btn {
      min-height: 2.25rem;
      padding-inline: 0.6rem;
    }
    .ext-viewport {
      min-height: 16rem;
    }
  }
</style>
