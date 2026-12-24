<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import type { Place, RoomSpotDef } from '@lifesim/engine';
  import {
    activeImageSource,
    assetStore,
    buildAssetCatalog,
    floorplanCoords,
    floorplanPath,
    generateSingleAsset,
    postureLabel,
    resolveInteriorMapAsset,
    stairMark,
    type FloorplanLayout,
    type FloorplanPoint,
    type FloorplanRoom,
    type PlacedFurnitureView,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  export interface MapNpc {
    id: string;
    name: string;
    short: string;
    roomId: string;
    spotId: string;
    spotName: string;
    busy: boolean;
  }

  export interface SpotQuickAction {
    id: string;
    label: string;
    detail?: string;
    primary?: boolean;
    disabled?: boolean;
    onClick: (from: HTMLButtonElement) => void;
  }

  let {
    place,
    layout,
    activeRoomId,
    activeSpot,
    npcs = [],
    placedFurniture = [],
    spotActions = [],
    dirtyDishes = 0,
    onSelectSpot,
    onSelectNpc,
    onFrontDoor,
  }: {
    place: Place;
    layout: FloorplanLayout;
    activeRoomId: string;
    activeSpot?: RoomSpotDef;
    npcs?: MapNpc[];
    placedFurniture?: PlacedFurnitureView[];
    spotActions?: SpotQuickAction[];
    dirtyDishes?: number;
    onSelectSpot: (roomId: string, spotId?: string) => void;
    onSelectNpc?: (npcId: string, fromEl?: HTMLElement | null) => void;
    onFrontDoor?: (fromEl?: HTMLElement | null) => void;
  } = $props();

  const furnitureByRoom = $derived.by(() => {
    const map = new Map<string, PlacedFurnitureView[]>();
    for (const f of placedFurniture) {
      const list = map.get(f.roomId) ?? [];
      list.push(f);
      map.set(f.roomId, list);
    }
    return map;
  });

  let hoverLabel = $state<string | null>(null);
  let mapTick = $state(0);
  let preferAi = $state(true);
  let mapBusy = $state(false);
  let mapError = $state<string | null>(null);
  let fpExpanded = $state(false);
  let fpZoom = $state(1);
  let fpCamX = $state(untrack(() => layout.width / 2));
  let fpCamY = $state(untrack(() => layout.height / 2));
  let fpLastPlaceId = untrack(() => place.id);
  let fpDrag: { id: number; sx: number; sy: number; ox: number; oy: number; moved: boolean; captured: boolean; el: SVGSVGElement | null } | null =
    null;
  let fpDragging = $state(false);
  let fpSuppressClickUntil = 0;

  $effect(() => {
    if (place.id !== fpLastPlaceId) {
      fpLastPlaceId = place.id;
      fpZoom = 1;
      fpCamX = layout.width / 2;
      fpCamY = layout.height / 2;
    }
  });

  const fpViewW = $derived(layout.width / fpZoom);
  const fpViewH = $derived(layout.height / fpZoom);

  function zoomFp(factor: number) {
    const next = Math.max(1, Math.min(2.4, fpZoom * factor));
    fpZoom = next;
    const hw = layout.width / (2 * next);
    const hh = layout.height / (2 * next);
    fpCamX = Math.max(hw, Math.min(layout.width - hw, fpCamX));
    fpCamY = Math.max(hh, Math.min(layout.height - hh, fpCamY));
  }

  function resetFpCam() {
    fpZoom = 1;
    fpCamX = layout.width / 2;
    fpCamY = layout.height / 2;
  }

  function onFpDown(e: PointerEvent) {
    if (e.button !== 0 || fpZoom <= 1.01) return;
    fpDrag = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      ox: fpCamX,
      oy: fpCamY,
      moved: false,
      captured: false,
      el: e.currentTarget as SVGSVGElement,
    };
  }
  function onFpMove(e: PointerEvent) {
    if (!fpDrag || e.pointerId !== fpDrag.id) return;
    const dx = e.clientX - fpDrag.sx;
    const dy = e.clientY - fpDrag.sy;
    if (!fpDrag.moved && Math.hypot(dx, dy) > 5) {
      fpDrag.moved = true;
      fpDragging = true;
      try {
        fpDrag.el?.setPointerCapture(e.pointerId);
        fpDrag.captured = true;
      } catch {
        // Ignore synthetic event capture failure
      }
    }
    if (fpDrag.moved) {
      const r = fpDrag.el?.getBoundingClientRect();
      const scale = r && r.width > 0 ? fpViewW / r.width : 1;
      const hw = fpViewW / 2;
      const hh = fpViewH / 2;
      fpCamX = Math.max(hw, Math.min(layout.width - hw, fpDrag.ox - dx * scale));
      fpCamY = Math.max(hh, Math.min(layout.height - hh, fpDrag.oy - dy * scale));
    }
  }
  function onFpUp(e: PointerEvent) {
    if (!fpDrag || e.pointerId !== fpDrag.id) return;
    if (fpDrag.moved) fpSuppressClickUntil = performance.now() + 80;
    if (fpDrag.captured) {
      try {
        fpDrag.el?.releasePointerCapture(e.pointerId);
      } catch {
        // Already released
      }
    }
    fpDrag = null;
    fpDragging = false;
  }
  function onFpWheel(e: WheelEvent) {
    if (!fpExpanded && e.ctrlKey === false && fpZoom <= 1.01 && e.deltaY > 0) return;
    e.preventDefault();
    zoomFp(e.deltaY < 0 ? 1.15 : 0.86);
  }
  function pickSpot(rId: string, sId?: string) {
    if (performance.now() < fpSuppressClickUntil) return;
    onSelectSpot(rId, sId);
  }
  function onFpWinKey(e: KeyboardEvent) {
    if (!fpExpanded || e.key !== 'Escape') return;
    if (document.querySelector('dialog:modal') || document.querySelector('[role="dialog"][aria-modal="true"]:not(.floorplan-wrap)')) return;
    e.preventDefault();
    e.stopPropagation();
    fpExpanded = false;
  }
  const offMapAsset = assetStore.onChange(() => mapTick++);
  const mapArt = $derived.by(() => {
    mapTick;
    return resolveInteriorMapAsset(place, layout, { activeRoomId, placedFurniture });
  });
  const showAiMap = $derived(mapArt.generated && preferAi);

  async function paintAiMap(redo = false) {
    const g = session.game;
    if (!g || mapBusy) return;
    const src = activeImageSource(g);
    if (!src) {
      ui.openPictures('map');
      return;
    }
    const entry = buildAssetCatalog(g).find((e) => e.key === mapArt.key);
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

  const activeRoom = $derived(layout.rooms.find((r) => r.room.id === activeRoomId)?.room ?? layout.rooms[0]?.room);

  // Offset characters slightly when multiple people share the exact same seat/spot
  const sharedOffset = (key: string, slotIndex: number, total: number): FloorplanPoint => {
    if (total <= 1) return { x: 0, y: 0 };
    const spread = Math.min(13, 24 / total);
    const dx = (slotIndex - (total - 1) / 2) * spread;
    return { x: dx, y: key ? 0 : 0 };
  };

  const spotOccupants = $derived.by(() => {
    const map = new Map<string, string[]>();
    const pKey = `${activeRoomId}:${activeSpot?.id ?? ''}`;
    map.set(pKey, ['__player__']);
    for (const npc of npcs) {
      const k = `${npc.roomId}:${npc.spotId}`;
      const list = map.get(k) ?? [];
      list.push(npc.id);
      map.set(k, list);
    }
    return map;
  });

  function targetPlayerPoint(lay: FloorplanLayout, rId: string, sId?: string): FloorplanPoint {
    const base = floorplanCoords(lay, rId, sId);
    const key = `${rId}:${sId ?? ''}`;
    const list = spotOccupants.get(key) ?? ['__player__'];
    const off = sharedOffset(key, list.indexOf('__player__'), list.length);
    return { x: base.x + off.x, y: base.y + off.y };
  }

  function targetNpcPoint(lay: FloorplanLayout, npc: MapNpc): FloorplanPoint {
    const base = floorplanCoords(lay, npc.roomId, npc.spotId);
    const key = `${npc.roomId}:${npc.spotId}`;
    const list = spotOccupants.get(key) ?? [npc.id];
    const off = sharedOffset(key, list.indexOf(npc.id), list.length);
    return { x: base.x + off.x, y: base.y + off.y };
  }

  function samplePolyline(pts: FloorplanPoint[], t: number): FloorplanPoint {
    if (!pts.length) return { x: 0, y: 0 };
    if (pts.length === 1 || t <= 0) return pts[0]!;
    if (t >= 1) return pts[pts.length - 1]!;
    const segs: number[] = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const len = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
      segs.push(len);
      total += len;
    }
    if (total < 0.01) return pts[pts.length - 1]!;
    let dist = t * total;
    for (let i = 0; i < segs.length; i++) {
      const len = segs[i]!;
      if (dist <= len || i === segs.length - 1) {
        const frac = len > 0 ? Math.min(1, Math.max(0, dist / len)) : 1;
        const a = pts[i]!;
        const b = pts[i + 1]!;
        return { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac };
      }
      dist -= len;
    }
    return pts[pts.length - 1]!;
  }

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Smooth doorway-to-doorway walking for the player token
  let playerPos = $state<FloorplanPoint>(untrack(() => targetPlayerPoint(layout, activeRoomId, activeSpot?.id)));
  let walkTrail = $state<FloorplanPoint[]>([]);
  let lastPlayerState = untrack(() => ({ placeId: place.id, roomId: activeRoomId, spotId: activeSpot?.id }));
  let playerRaf = 0;

  $effect(() => {
    const pid = place.id;
    const rid = activeRoomId;
    const sid = activeSpot?.id;
    const lay = layout;
    const end = targetPlayerPoint(lay, rid, sid);

    untrack(() => {
      if (playerRaf) {
        cancelAnimationFrame(playerRaf);
        playerRaf = 0;
      }
      if (pid !== lastPlayerState.placeId || prefersReducedMotion()) {
        playerPos = end;
        walkTrail = [];
        lastPlayerState = { placeId: pid, roomId: rid, spotId: sid };
        return;
      }
      if (rid === lastPlayerState.roomId && sid === lastPlayerState.spotId) {
        playerPos = end;
        return;
      }
      const rawPath = floorplanPath(lay, lastPlayerState.roomId, lastPlayerState.spotId, rid, sid);
      const pts: FloorplanPoint[] = [playerPos, ...rawPath.slice(1, -1), end];
      let totalDist = 0;
      for (let i = 1; i < pts.length; i++) {
        totalDist += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
      }
      lastPlayerState = { placeId: pid, roomId: rid, spotId: sid };

      if (totalDist < 3) {
        playerPos = end;
        walkTrail = [];
        return;
      }

      const duration = Math.min(680, Math.max(320, totalDist * 2.1));
      walkTrail = pts;
      if (document.hidden) {
        playerPos = end;
        walkTrail = [];
        return;
      }
      const startTime = performance.now();
      const step = (now: number) => {
        if (document.hidden) {
          playerPos = end;
          playerRaf = 0;
          walkTrail = [];
          return;
        }
        const raw = Math.min(1, (now - startTime) / duration);
        const eased = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
        playerPos = samplePolyline(pts, eased);
        if (raw < 1) {
          playerRaf = requestAnimationFrame(step);
        } else {
          playerRaf = 0;
          walkTrail = [];
        }
      };
      playerRaf = requestAnimationFrame(step);
    });
  });

  // Smooth doorway-to-doorway walking for NPC tokens
  let npcPos = $state<Record<string, FloorplanPoint>>({});
  let lastNpcLocs: Record<string, { placeId: string; roomId: string; spotId: string }> = {};
  const npcRafs = new Map<string, number>();

  $effect(() => {
    const pid = place.id;
    const lay = layout;
    const list = npcs;

    untrack(() => {
      const liveIds = new Set(list.map((n) => n.id));
      for (const [id, handle] of npcRafs) {
        if (!liveIds.has(id)) {
          cancelAnimationFrame(handle);
          npcRafs.delete(id);
        }
      }
      const nextPos: Record<string, FloorplanPoint> = { ...npcPos };
      for (const npc of list) {
        const end = targetNpcPoint(lay, npc);
        const prev = lastNpcLocs[npc.id];
        if (!prev || prev.placeId !== pid || prefersReducedMotion()) {
          nextPos[npc.id] = end;
          lastNpcLocs[npc.id] = { placeId: pid, roomId: npc.roomId, spotId: npc.spotId };
          continue;
        }
        if (prev.roomId === npc.roomId && prev.spotId === npc.spotId) {
          nextPos[npc.id] = end;
          continue;
        }
        const curPt = nextPos[npc.id] ?? floorplanCoords(lay, prev.roomId, prev.spotId);
        const rawPath = floorplanPath(lay, prev.roomId, prev.spotId, npc.roomId, npc.spotId);
        const pts: FloorplanPoint[] = [curPt, ...rawPath.slice(1, -1), end];
        lastNpcLocs[npc.id] = { placeId: pid, roomId: npc.roomId, spotId: npc.spotId };

        const existing = npcRafs.get(npc.id);
        if (existing) cancelAnimationFrame(existing);
        if (document.hidden) {
          nextPos[npc.id] = end;
          continue;
        }
        const startTime = performance.now();
        const duration = 620;
        const step = (now: number) => {
          if (document.hidden) {
            npcPos = { ...npcPos, [npc.id]: end };
            npcRafs.delete(npc.id);
            return;
          }
          const raw = Math.min(1, (now - startTime) / duration);
          const eased = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
          npcPos = { ...npcPos, [npc.id]: samplePolyline(pts, eased) };
          if (raw < 1) {
            npcRafs.set(npc.id, requestAnimationFrame(step));
          } else {
            npcRafs.delete(npc.id);
          }
        };
        npcRafs.set(npc.id, requestAnimationFrame(step));
      }
      npcPos = nextPos;
    });
  });

  onDestroy(() => {
    if (playerRaf) cancelAnimationFrame(playerRaf);
    for (const h of npcRafs.values()) cancelAnimationFrame(h);
    npcRafs.clear();
    offMapAsset();
  });

  function compactLabel(name: string, width: number): string {
    const maxChars = Math.max(9, Math.floor((width - 12) / 5.4));
    if (name.length <= maxChars) return name;
    return name.slice(0, maxChars - 1).trimEnd() + '…';
  }

  function npcInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
    return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
  }

  function spotActionVerb(posture: RoomSpotDef['posture']): string {
    return posture === 'sit' ? 'Sit at' : posture === 'lie' ? 'Lie on' : 'Stand at';
  }

  function handleKey(e: KeyboardEvent, fn: () => void) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      fn();
    }
  }

  function isNpcInRoom(r: FloorplanRoom): number {
    return npcs.filter((n) => n.roomId === r.room.id).length;
  }

  const trailPointsStr = $derived(walkTrail.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
  const ent = $derived(layout.entrance);
  const entAtBottom = $derived(layout.entrance.side === 'bottom');
</script>

<svelte:window onkeydowncapture={onFpWinKey} />

{#if fpExpanded}
  <button type="button" class="fp-backdrop" aria-label="Close expanded floorplan" onclick={() => (fpExpanded = false)}></button>
{/if}

<div
  class="floorplan-wrap"
  class:expanded={fpExpanded}
  role={fpExpanded ? 'dialog' : undefined}
  aria-modal={fpExpanded ? 'true' : undefined}
  aria-label={fpExpanded ? `Expanded floorplan of ${place.name}` : undefined}
>
  <div class="floorplan-head">
    <div class="fp-status">
      <span class="fp-title">Floorplan · {place.name}</span>
      {#if activeRoom}
        <span class="fp-posture" aria-live="polite">
          {#if activeSpot}
            {postureLabel(activeSpot.posture)} · <strong>{activeSpot.name}</strong> ({activeRoom.name})
          {:else}
            In <strong>{activeRoom.name}</strong>
          {/if}
        </span>
      {/if}
    </div>
    <span class="fp-legend">
      <span class="leg-item"><i class="dot you"></i>You</span>
      {#if npcs.length > 0}
        <span class="leg-item"><i class="dot npc"></i>{npcs.length === 1 ? '1 person' : `${npcs.length} people`}</span>
      {/if}
      <span class="map-art-ctrl">
        {#if mapArt.generated}
          <button
            type="button"
            class="map-chip"
            class:active={showAiMap}
            aria-pressed={showAiMap}
            onclick={() => (preferAi = !preferAi)}
            title={showAiMap ? 'Switch to crisp illustrated SVG layer' : 'Show painted AI map layer'}
          >
            {showAiMap ? 'AI' : 'SVG'}
          </button>
          <button type="button" class="map-chip" disabled={mapBusy} onclick={() => paintAiMap(true)} title="Re-paint AI map from SVG layout">
            {mapBusy ? '…' : '↻'}
          </button>
        {:else}
          <button
            type="button"
            class="map-chip"
            disabled={mapBusy}
            onclick={() => paintAiMap(false)}
            title="Generate an AI map painted cleanly from this SVG floorplan"
          >
            {mapBusy ? 'Painting…' : 'AI Map'}
          </button>
        {/if}
        {#if fpExpanded}
          <button type="button" class="map-chip close-exp" onclick={() => (fpExpanded = false)}>Done</button>
        {/if}
      </span>
    </span>
  </div>
  {#if mapError}
    <p class="fp-err" role="alert">{mapError}</p>
  {/if}

  <div class="fp-viewport" class:dragging={fpDragging} class:can-pan={fpZoom > 1.01}>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <svg
      class="floorplan-svg"
      viewBox="{fpCamX - fpViewW / 2} {fpCamY - fpViewH / 2} {fpViewW} {fpViewH}"
      role="group"
      aria-label="Interior 2D floorplan"
      onpointerdown={onFpDown}
      onpointermove={onFpMove}
      onpointerup={onFpUp}
      onpointercancel={onFpUp}
      onwheel={onFpWheel}
    >
      <!-- Illustrated pure-SVG floorplan OR img2img AI-painted map locked pixel-for-pixel to layout -->
      <defs>
        <pattern id="fp-pat-wood" width="16" height="8" patternUnits="userSpaceOnUse">
          <rect width="16" height="8" fill="rgba(168, 128, 92, 0.14)" />
          <path d="M0 4 H16 M8 0 V4 M16 4 V8" stroke="rgba(120, 82, 48, 0.24)" stroke-width="0.6" />
        </pattern>
        <pattern id="fp-pat-tile" width="10" height="10" patternUnits="userSpaceOnUse">
          <rect width="10" height="10" fill="rgba(165, 208, 224, 0.14)" />
          <path d="M0 0 H10 V10" fill="none" stroke="rgba(148, 184, 204, 0.28)" stroke-width="0.6" />
        </pattern>
        <pattern id="fp-pat-tatami" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill="rgba(196, 186, 122, 0.16)" />
          <rect x="0.5" y="0.5" width="7" height="15" fill="none" stroke="rgba(86, 102, 72, 0.32)" stroke-width="0.7" />
          <rect x="8.5" y="0.5" width="7" height="15" fill="none" stroke="rgba(86, 102, 72, 0.32)" stroke-width="0.7" />
        </pattern>
      </defs>
      <image href={showAiMap ? mapArt.url : mapArt.svgUrl} x="0" y="0" width={layout.width} height={layout.height} preserveAspectRatio="none" />

      <!-- Interactive Room Hitboxes + Placed Furniture Overlays + Named Interactive Spots -->
      {#each layout.rooms as r (r.room.id)}
        {@const isActive = r.room.id === activeRoomId}
        {@const npcCount = isNpcInRoom(r)}
        {@const showDishes = dirtyDishes > 0 && (r.room.id === 'kitchen' || r.room.kind === 'kitchen')}
        {@const roomFurn = furnitureByRoom.get(r.room.id) ?? []}
        {@const rLbl = compactLabel(r.room.name, r.w - 14)}
        {@const rPillW = Math.min(r.w - 10, Math.max(32, rLbl.length * 5.2 + 12))}

        {@const patFill =
          r.room.kind === 'kitchen' || r.room.kind === 'bathroom' || r.room.kind === 'clinic'
            ? 'url(#fp-pat-tile)'
            : r.room.kind === 'dojo' || r.room.kind === 'gym'
              ? 'url(#fp-pat-tatami)'
              : 'url(#fp-pat-wood)'}
        <g class="fp-room" class:active={isActive}>
          <!-- Clickable room floor with subtle kind-specific architectural texture -->
          <rect x={r.x + 1} y={r.y + 1} width={Math.max(2, r.w - 2)} height={Math.max(2, r.h - 2)} rx="3" fill={patFill} pointer-events="none" />
          <rect
            class="room-box"
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            rx="3.5"
            fill={isActive ? 'rgba(240, 192, 100, 0.08)' : 'transparent'}
            stroke={isActive ? '#f0c064' : 'rgba(196, 206, 224, 0.22)'}
            stroke-width={isActive ? 1.7 : 0.8}
            role="button"
            tabindex="0"
            aria-label="Go to {r.room.name}{isActive ? ' (current room)' : ''}{npcCount ? `, ${npcCount} here` : ''}"
            aria-pressed={isActive}
            onclick={() => pickSpot(r.room.id)}
            onkeydown={(e) => handleKey(e, () => pickSpot(r.room.id))}
            onmouseenter={() => (hoverLabel = `Walk to ${r.room.name}`)}
            onmouseleave={() => (hoverLabel = null)}
          />

          <!-- Named Interactive Seats & Standing Spots -->
          {#each r.spots as sp (sp.spot.id)}
            {@const isHere = isActive && activeSpot?.id === sp.spot.id}
            <g
              class="fp-spot"
              class:spot-active={isHere}
              role="button"
              tabindex="0"
              aria-label="{spotActionVerb(sp.spot.posture)} {sp.spot.name} in {r.room.name}{isHere ? ' (you are here)' : ''}"
              aria-pressed={isHere}
              onclick={(e) => {
                e.stopPropagation();
                pickSpot(r.room.id, sp.spot.id);
              }}
              onkeydown={(e) => handleKey(e, () => pickSpot(r.room.id, sp.spot.id))}
              onmouseenter={() => (hoverLabel = `${spotActionVerb(sp.spot.posture)} ${sp.spot.name} · ${r.room.name}`)}
              onmouseleave={() => (hoverLabel = null)}
            >
              <title>{spotActionVerb(sp.spot.posture)} {sp.spot.name} ({r.room.name})</title>
              <!-- Invisible forgiving hit target -->
              <circle cx={sp.x} cy={sp.y} r="12" fill="transparent" />

              {#if sp.spot.posture === 'sit'}
                <!-- Seat / chair / booth glyph -->
                <rect
                  class="spot-glyph"
                  x={sp.x - 8}
                  y={sp.y - 5.5}
                  width="16"
                  height="11"
                  rx="3"
                  fill={isHere ? 'rgba(240, 192, 100, 0.28)' : 'rgba(148, 172, 206, 0.16)'}
                  stroke={isHere ? '#f0c064' : 'rgba(182, 200, 228, 0.55)'}
                  stroke-width={isHere ? 1.4 : 0.9}
                />
                <line
                  x1={sp.x - 5.5}
                  y1={sp.y - 7}
                  x2={sp.x + 5.5}
                  y2={sp.y - 7}
                  stroke={isHere ? '#f0c064' : 'rgba(182, 200, 228, 0.55)'}
                  stroke-width="1.3"
                  stroke-linecap="round"
                />
              {:else if sp.spot.posture === 'lie'}
                <!-- Bed / lounge glyph -->
                <rect
                  class="spot-glyph"
                  x={sp.x - 10}
                  y={sp.y - 6}
                  width="20"
                  height="12"
                  rx="2.5"
                  fill={isHere ? 'rgba(240, 192, 100, 0.28)' : 'rgba(192, 168, 218, 0.18)'}
                  stroke={isHere ? '#f0c064' : 'rgba(204, 186, 230, 0.58)'}
                  stroke-width={isHere ? 1.4 : 0.9}
                />
                <rect x={sp.x + 3.5} y={sp.y - 3.8} width="4.5" height="7.6" rx="1" fill={isHere ? '#f0c064' : 'rgba(225, 232, 244, 0.45)'} />
              {:else}
                <!-- Standing station glyph -->
                <circle
                  class="spot-glyph"
                  cx={sp.x}
                  cy={sp.y}
                  r="6.5"
                  fill={isHere ? 'rgba(240, 192, 100, 0.22)' : 'rgba(148, 172, 206, 0.10)'}
                  stroke={isHere ? '#f0c064' : 'rgba(182, 200, 228, 0.5)'}
                  stroke-width={isHere ? 1.3 : 0.85}
                  stroke-dasharray={isHere ? undefined : '2.2 1.8'}
                />
                <circle cx={sp.x} cy={sp.y} r="1.6" fill={isHere ? '#f0c064' : 'rgba(182, 200, 228, 0.55)'} />
              {/if}

              {#if isActive}
                {@const spotPillW = Math.max(26, sp.spot.name.length * 3.8 + 8)}
                <rect
                  x={sp.x - spotPillW / 2}
                  y={sp.y + 7.5}
                  width={spotPillW}
                  height="9.5"
                  rx="4.75"
                  fill={isHere ? 'rgba(20, 24, 34, 0.94)' : 'rgba(14, 18, 28, 0.84)'}
                  stroke={isHere ? 'rgba(240, 192, 100, 0.72)' : 'rgba(166, 188, 218, 0.25)'}
                  stroke-width="0.6"
                  pointer-events="none"
                />
                <text
                  class="spot-tag"
                  x={sp.x}
                  y={sp.y + 14.3}
                  text-anchor="middle"
                  font-size="6.1"
                  font-weight={isHere ? '700' : '600'}
                  fill={isHere ? '#f7d88b' : '#dbe3f0'}
                  pointer-events="none"
                >
                  {sp.spot.name}
                </text>
              {/if}
            </g>
          {/each}

          <!-- Live Owned Home Furniture Upgrades placed in this room -->
          {#if roomFurn.length > 0}
            <g class="owned-furn" pointer-events="none">
              {#each roomFurn as f, fi (f.id + ':' + fi)}
                {#if f.id === 'rug'}
                  <rect
                    x={r.x + r.w * 0.22}
                    y={r.y + r.h * 0.28}
                    width={r.w * 0.52}
                    height={r.h * 0.36}
                    rx="3"
                    fill="rgba(218, 154, 88, 0.16)"
                    stroke="rgba(240, 192, 100, 0.45)"
                    stroke-width="0.9"
                  />
                {:else if f.id === 'houseplant'}
                  <circle cx={r.x + r.w - 11 - fi * 8} cy={r.y + 11} r="4.8" fill="rgba(96, 196, 128, 0.72)" stroke="#121722" stroke-width="0.9" />
                  <circle cx={r.x + r.w - 11 - fi * 8} cy={r.y + 11} r="1.8" fill="#d8f5df" />
                {:else if f.id === 'floor-lamp'}
                  <circle cx={r.x + 12} cy={r.y + 12} r="7.5" fill="rgba(248, 212, 120, 0.22)" />
                  <circle cx={r.x + 12} cy={r.y + 12} r="2.6" fill="#f7d88b" />
                {:else if f.id === 'dishwasher'}
                  <rect
                    x={r.x + r.w - 48}
                    y={r.y + 6}
                    width="14"
                    height="10"
                    rx="1.5"
                    fill="rgba(182, 206, 224, 0.36)"
                    stroke="#9ed2f0"
                    stroke-width="0.9"
                  />
                  <circle cx={r.x + r.w - 37} cy={r.y + 9} r="1.1" fill="#6ae09c" />
                {:else if f.id === 'fridge-freezer'}
                  <rect
                    x={r.x + 5}
                    y={r.y + r.h - 34}
                    width="16"
                    height="18"
                    rx="2"
                    fill="rgba(146, 214, 244, 0.36)"
                    stroke="#f0c064"
                    stroke-width="0.95"
                  />
                {:else if f.id === 'stand-mixer'}
                  <circle cx={r.x + 14} cy={r.y + 10} r="3.6" fill="#e88a6b" stroke="#121722" stroke-width="0.8" />
                {:else if f.id === 'bookshelf' || f.id === 'pantry-rack' || f.id === 'oak-wardrobe' || f.id === 'chest-of-drawers'}
                  <rect
                    x={r.x + 6}
                    y={r.y + 5}
                    width="26"
                    height="6.5"
                    rx="1.2"
                    fill="rgba(218, 170, 110, 0.42)"
                    stroke="#f0c064"
                    stroke-width="0.85"
                  />
                {:else if f.id === 'study-desk' || f.id === 'standing-desk'}
                  <rect
                    x={r.x + r.w * 0.38}
                    y={r.y + r.h * 0.56}
                    width="22"
                    height="10"
                    rx="1.5"
                    fill="rgba(208, 166, 114, 0.34)"
                    stroke="#f0c064"
                    stroke-width="0.85"
                  />
                  <rect x={r.x + r.w * 0.43} y={r.y + r.h * 0.59} width="8" height="4.5" rx="0.8" fill="rgba(130, 210, 250, 0.72)" />
                {:else if f.id === 'home-yoga-mat'}
                  <rect
                    x={r.x + 12}
                    y={r.y + r.h - 22}
                    width="24"
                    height="10"
                    rx="2"
                    fill="rgba(182, 152, 224, 0.34)"
                    stroke="#c8b2f2"
                    stroke-width="0.9"
                  />
                {:else if f.id === 'home-dumbbells' || f.id === 'home-bench'}
                  <rect
                    x={r.x + r.w - 34}
                    y={r.y + r.h - 22}
                    width="22"
                    height="9"
                    rx="1.8"
                    fill="rgba(160, 178, 204, 0.34)"
                    stroke="#f0c064"
                    stroke-width="0.9"
                  />
                {:else if f.id === 'home-heavy-bag'}
                  <circle cx={r.x + r.w - 14} cy={r.y + 16} r="5.2" fill="rgba(220, 108, 92, 0.45)" stroke="#f0a890" stroke-width="1" />
                {:else if f.id === 'home-rower'}
                  <rect
                    x={r.x + r.w * 0.42}
                    y={r.y + r.h - 20}
                    width="28"
                    height="8"
                    rx="2"
                    fill="rgba(118, 198, 220, 0.3)"
                    stroke="#9ed2f0"
                    stroke-width="0.9"
                  />
                {:else if f.id === 'home-pullup-bar' || f.id === 'home-rings'}
                  <line
                    x1={r.x + r.w * 0.42}
                    y1={r.y + 6}
                    x2={r.x + r.w * 0.62}
                    y2={r.y + 6}
                    stroke="#f0c064"
                    stroke-width="2"
                    stroke-linecap="round"
                  />
                {:else if f.id === 'storage-bench'}
                  <rect
                    x={r.x + 10}
                    y={r.y + r.h - 21}
                    width="22"
                    height="6"
                    rx="1.5"
                    fill="rgba(196, 168, 134, 0.36)"
                    stroke="#f0c064"
                    stroke-width="0.8"
                  />
                {:else if f.id === 'poster'}
                  <rect x={r.x + r.w * 0.45} y={r.y + 2} width="16" height="3.2" rx="0.8" fill="#f0c064" opacity="0.85" />
                {/if}
              {/each}
              <!-- Subtle room upgrade indicator -->
              <rect
                x={r.x + r.w - 25}
                y={r.y + 4}
                width="21"
                height="10.5"
                rx="5.25"
                fill="rgba(240, 192, 100, 0.22)"
                stroke="rgba(240, 192, 100, 0.6)"
                stroke-width="0.7"
              />
              <text x={r.x + r.w - 14.5} y={r.y + 11.4} text-anchor="middle" font-size="6" font-weight="800" fill="#f7d88b">
                ✦{roomFurn.length}
              </text>
            </g>
          {/if}

          <!-- Dirty dishes sink indicator -->
          {#if showDishes}
            {@const sinkTxt = `Sink ${dirtyDishes}`}
            {@const sinkW = Math.min(r.w - 10, Math.max(38, sinkTxt.length * 4.6 + 10))}
            <g pointer-events="none">
              <rect x={r.x + r.w - sinkW - 5} y={r.y + r.h - 19} width={sinkW} height="12" rx="6" fill="rgba(232, 120, 92, 0.92)" />
              <text x={r.x + r.w - sinkW / 2 - 5} y={r.y + r.h - 10.7} text-anchor="middle" font-size="6.8" font-weight="800" fill="#141820">
                {sinkTxt}
              </text>
            </g>
          {/if}

          <!-- Crisp non-overlapping room label pill at top-left -->
          <g pointer-events="none">
            <rect
              x={r.x + 5}
              y={r.y + 4.5}
              width={rPillW}
              height="12"
              rx="4"
              fill={isActive ? 'rgba(22, 26, 36, 0.94)' : 'rgba(14, 18, 28, 0.84)'}
              stroke={isActive ? 'rgba(240, 192, 100, 0.75)' : 'rgba(168, 190, 220, 0.28)'}
              stroke-width="0.65"
            />
            <text
              class="room-label"
              x={r.x + 10}
              y={r.y + 12.8}
              font-size="7.6"
              font-weight={isActive ? '800' : '700'}
              fill={isActive ? '#f7d88b' : '#d6dfed'}
            >
              {rLbl}
            </text>
          </g>
        </g>
      {/each}

      <!-- Connecting doorways drawn over shared room walls -->
      {#each layout.rooms as r (r.room.id + ':doors')}
        {#each r.doors as d, di (di)}
          {#if d.stairs}
            {#each [stairMark(d.x, d.y, d.stairs.lower, true), stairMark(d.stairs.x, d.stairs.y, d.stairs.upper, false)] as m, mi (mi)}
              <g pointer-events="none">
                <rect x={m.x} y={m.y} width={m.w} height={m.h} rx="1" fill="#2b3340" stroke="#cdd9ea" stroke-width="0.9" />
                <path d={m.treads} stroke="#8d9db3" stroke-width="0.8" />
                <path d={m.arrow} fill="none" stroke="#f0c064" stroke-width="1.4" />
              </g>
            {/each}
          {:else if d.horizontal}
            <rect x={d.x - 11} y={d.y - 3.6} width="22" height="7.2" fill="#121722" pointer-events="none" />
            <line
              x1={d.x - 10}
              y1={d.y}
              x2={d.x + 10}
              y2={d.y}
              stroke="#f0c064"
              stroke-width="1.2"
              stroke-dasharray="2.5 2"
              opacity="0.85"
              pointer-events="none"
            />
          {:else}
            <rect x={d.x - 3.6} y={d.y - 11} width="7.2" height="22" fill="#121722" pointer-events="none" />
            <line
              x1={d.x}
              y1={d.y - 10}
              x2={d.x}
              y2={d.y + 10}
              stroke="#f0c064"
              stroke-width="1.2"
              stroke-dasharray="2.5 2"
              opacity="0.85"
              pointer-events="none"
            />
          {/if}
        {/each}
      {/each}

      <!-- Which storey each band of rooms is -->
      {#each layout.levels ?? [] as l (l.level)}
        <text
          x={layout.width - 10}
          y={l.y + l.h - 9}
          text-anchor="end"
          font-size="7"
          font-weight="700"
          fill="#d6dfed"
          stroke="#0b0f16"
          stroke-width="2.4"
          paint-order="stroke"
          pointer-events="none"
        >
          {l.name}
        </text>
      {/each}

      <!-- Active walking footstep path through doorways -->
      {#if walkTrail.length >= 2}
        <polyline
          points={trailPointsStr}
          fill="none"
          stroke="#f0c064"
          stroke-width="1.5"
          stroke-dasharray="3.5 3"
          stroke-linecap="round"
          stroke-linejoin="round"
          opacity="0.75"
          pointer-events="none"
        />
      {/if}

      <!-- Animated Clickable NPC Tokens -->
      {#each npcs as npc (npc.id)}
        {@const pt = npcPos[npc.id] ?? targetNpcPoint(layout, npc)}
        <g
          class="npc-pin"
          role="button"
          tabindex="0"
          aria-label="Walk to {npc.name} at {npc.spotName}"
          onclick={(e) => {
            e.stopPropagation();
            onSelectNpc?.(npc.id, e.currentTarget as unknown as HTMLElement);
          }}
          onkeydown={(e) => handleKey(e, () => onSelectNpc?.(npc.id, null))}
          onmouseenter={() => (hoverLabel = `Walk to ${npc.name} (${npc.spotName})`)}
          onmouseleave={() => (hoverLabel = null)}
        >
          <title>{npc.name} · {npc.spotName} (click to walk over & talk)</title>
          <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
          <circle class="npc-dot" cx={pt.x} cy={pt.y} r="6.8" fill={npc.busy ? '#d89b5c' : '#4cb5ab'} stroke="#121722" stroke-width="1.4" />
          <text x={pt.x} y={pt.y + 2.4} text-anchor="middle" font-size="6.3" font-weight="800" fill="#101820" pointer-events="none">
            {npcInitials(npc.short)}
          </text>
        </g>
      {/each}

      <!-- Animated Player Token ("You") -->
      {#if activeRoom}
        {@const tagLeft = playerPos.x > layout.width - 48}
        {@const tagX = Math.max(4, Math.min(layout.width - 30, tagLeft ? playerPos.x - 34 : playerPos.x + 8))}
        <g class="player-pin" pointer-events="none">
          <circle cx={playerPos.x} cy={playerPos.y} r="10.2" fill="rgba(240, 192, 100, 0.16)" stroke="#f0c064" stroke-width="0.9" opacity="0.72" />
          <circle cx={playerPos.x} cy={playerPos.y} r="5.6" fill="#f0c064" stroke="#121722" stroke-width="1.5" />
          <rect x={tagX} y={playerPos.y - 5.8} width="26" height="11.5" rx="5.75" fill="#f0c064" />
          <text x={tagX + 13} y={playerPos.y + 2.3} text-anchor="middle" font-size="6.8" font-weight="800" fill="#141822"> You </text>
        </g>
      {/if}

      <!-- Clickable Front Entrance Door aligned to layout.entrance (rendered on top so room hitboxes never intercept clicks) -->
      <g
        class="fp-door-exit"
        role="button"
        tabindex="0"
        aria-label="Front door: step outside or travel"
        onclick={(e) => {
          e.stopPropagation();
          onFrontDoor?.(e.currentTarget as unknown as HTMLElement);
        }}
        onkeydown={(e) => handleKey(e, () => onFrontDoor?.(null))}
        onmouseenter={() => (hoverLabel = 'Front Door · Click to step outside or travel')}
        onmouseleave={() => (hoverLabel = null)}
      >
        <title>Front Door — Step outside / Travel</title>
        {#if entAtBottom}
          <rect x={ent.x - 18} y={ent.y - 7} width="36" height="16" fill="transparent" />
          <line x1={ent.x - 12} y1={ent.y} x2={ent.x + 12} y2={ent.y} stroke="#f0c064" stroke-width="1.5" stroke-dasharray="2.5 2" />
          <rect
            class="exit-pill"
            x={ent.x - 13}
            y={ent.y - 4.5}
            width="26"
            height="10.5"
            rx="5.25"
            fill="#1c2333"
            stroke="#f0c064"
            stroke-width="0.9"
          />
          <text x={ent.x} y={ent.y + 3} text-anchor="middle" font-size="6.2" font-weight="800" fill="#f7d88b" pointer-events="none">Exit</text>
        {:else}
          <rect x={ent.x - 8} y={ent.y - 16} width="30" height="32" fill="transparent" />
          <line x1={ent.x} y1={ent.y - 12} x2={ent.x} y2={ent.y + 12} stroke="#f0c064" stroke-width="1.5" stroke-dasharray="2.5 2" />
          <rect
            class="exit-pill"
            x={ent.x - 6}
            y={ent.y - 5.25}
            width="24"
            height="10.5"
            rx="5.25"
            fill="#1c2333"
            stroke="#f0c064"
            stroke-width="0.9"
          />
          <text x={ent.x + 6} y={ent.y + 2.2} text-anchor="middle" font-size="6" font-weight="800" fill="#f7d88b" pointer-events="none">Exit</text>
        {/if}
      </g>
    </svg>
    <div class="fp-cam-controls" role="toolbar" aria-label="Floorplan camera controls">
      <button type="button" class="fp-cam-btn" aria-label="Zoom floorplan in" onclick={() => zoomFp(1.25)}>+</button>
      <button type="button" class="fp-cam-btn" aria-label="Zoom floorplan out" onclick={() => zoomFp(0.8)}>−</button>
      {#if fpZoom > 1.01}
        <button type="button" class="fp-cam-btn" aria-label="Reset floorplan zoom" onclick={resetFpCam}>⌖</button>
      {/if}
      <button
        type="button"
        class="fp-cam-btn"
        aria-label={fpExpanded ? 'Close expanded floorplan' : 'Expand floorplan'}
        onclick={() => (fpExpanded = !fpExpanded)}
      >
        {fpExpanded ? '✕' : '⛶'}
      </button>
    </div>
  </div>
  {#if spotActions.length > 0}
    <div class="spot-action-bar" role="toolbar" aria-label="Quick actions at {activeSpot?.name ?? activeRoom?.name ?? 'current spot'}">
      <span class="sab-label">{activeSpot?.name ?? activeRoom?.name ?? 'Here'}:</span>
      {#each spotActions as act (act.id)}
        <button type="button" class="sab-btn" class:primary={act.primary} disabled={act.disabled} onclick={(e) => act.onClick(e.currentTarget)}>
          <span>{act.label}</span>
          {#if act.detail}<small>{act.detail}</small>{/if}
        </button>
      {/each}
    </div>
  {/if}
  <p class="fp-caption">{hoverLabel ?? 'Click any room, seat, standing spot, person, or the Exit door.'}</p>
</div>

<style>
  .fp-backdrop {
    position: fixed;
    inset: 0;
    z-index: calc(var(--z-pop) - 1);
    background: var(--scrim);
    border: none;
    cursor: pointer;
  }
  .floorplan-wrap {
    flex: none;
    padding: 0.4rem 0.55rem 0.5rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
  }
  .floorplan-wrap.expanded {
    position: fixed;
    inset: 1rem;
    z-index: var(--z-pop);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    padding: 0.75rem;
    box-shadow: var(--shadow-modal);
  }
  .floorplan-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    font-size: var(--t-xs);
  }
  .fp-status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
  }
  .fp-title {
    font-weight: 700;
    color: var(--paper);
    letter-spacing: 0.02em;
  }
  .fp-posture {
    padding: 0.1rem 0.5rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--sodium);
    color: var(--paper);
    font-size: 0.72rem;
  }
  .fp-posture strong {
    color: var(--sodium);
  }
  .fp-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
    color: var(--muted);
  }
  .leg-item {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }
  .dot {
    width: 0.48rem;
    height: 0.48rem;
    border-radius: 50%;
    display: inline-block;
  }
  .dot.you {
    background: #f0c064;
  }
  .dot.npc {
    background: #4cb5ab;
  }
  .map-art-ctrl {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
  }
  .map-chip {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    border-radius: 999px;
    padding: 0.1rem 0.44rem;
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
  .fp-err {
    margin: 0;
    font-size: 0.72rem;
    color: var(--bad);
  }
  .close-exp {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .fp-viewport {
    position: relative;
    width: 100%;
    flex: 1 1 auto;
    min-height: 0;
    border-radius: var(--r-md);
    overflow: hidden;
    border: 1px solid var(--line);
    background: var(--stage-bg);
  }
  .fp-viewport.can-pan {
    cursor: grab;
    touch-action: none;
  }
  .fp-viewport.dragging {
    cursor: grabbing;
  }
  .fp-cam-controls {
    position: absolute;
    top: 0.36rem;
    right: 0.36rem;
    display: inline-flex;
    gap: 0.2rem;
  }
  .fp-cam-btn {
    width: 1.75rem;
    height: 1.75rem;
    display: grid;
    place-items: center;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: color-mix(in srgb, var(--stage-bg) 88%, transparent);
    color: var(--paper);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
    line-height: 1;
  }
  .fp-cam-btn:hover {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .fp-caption {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.3;
    min-height: 1.1rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .floorplan-svg {
    width: 100%;
    height: auto;
    display: block;
    background: var(--stage-bg);
  }
  .floorplan-wrap.expanded .floorplan-svg {
    height: 100%;
    max-height: calc(100vh - 10rem);
  }
  .room-box {
    cursor: pointer;
    outline: none;
  }
  .room-box:hover,
  .room-box:focus-visible {
    stroke: #f0c064;
    stroke-width: 1.8;
  }
  .fp-spot {
    cursor: pointer;
    outline: none;
  }
  .fp-spot:hover .spot-glyph,
  .fp-spot:focus-visible .spot-glyph {
    stroke: #f0c064;
    stroke-width: 1.6;
    fill: rgba(240, 192, 100, 0.28);
  }
  .npc-pin {
    cursor: pointer;
    outline: none;
  }
  .npc-pin:hover .npc-dot,
  .npc-pin:focus-visible .npc-dot {
    stroke: #f0c064;
    stroke-width: 1.8;
  }
  .fp-door-exit {
    cursor: pointer;
    outline: none;
  }
  .fp-door-exit:hover .exit-pill,
  .fp-door-exit:focus-visible .exit-pill {
    fill: #f0c064;
  }
  .fp-door-exit:hover text,
  .fp-door-exit:focus-visible text {
    fill: #141822;
  }
  .spot-action-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    padding: 0.38rem 0.55rem;
    border-radius: var(--r-md);
    background: var(--raised);
    border: 1px solid var(--line);
  }
  .sab-label {
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--muted);
    margin-right: 0.15rem;
  }
  .sab-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: var(--r-sm);
    padding: 0.24rem 0.62rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .sab-btn:hover:enabled {
    border-color: var(--sodium);
  }
  .sab-btn.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .sab-btn small {
    font-weight: 600;
    opacity: 0.8;
  }
  .sab-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  @media (max-width: 860px) {
    .fp-cam-btn {
      width: 2.5rem;
      height: 2.5rem;
      font-size: 1rem;
    }
    .fp-caption {
      font-size: 0.7rem;
    }
  }
</style>
