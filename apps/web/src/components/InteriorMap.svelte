<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import type { Place, RoomSpotDef } from '@lifesim/engine';
  import {
    floorplanCoords,
    floorplanPath,
    postureLabel,
    type FloorplanLayout,
    type FloorplanPoint,
    type FloorplanRoom,
    type PlacedFurnitureView,
  } from '@lifesim/bundled';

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
      const startTime = performance.now();
      const step = (now: number) => {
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
        const startTime = performance.now();
        const duration = 620;
        const step = (now: number) => {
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
  });

  function floorTint(kind: string | undefined, active: boolean): string {
    if (active) return 'rgba(240, 192, 100, 0.14)';
    switch (kind) {
      case 'kitchen':
        return 'rgba(130, 168, 184, 0.10)';
      case 'bathroom':
      case 'locker':
        return 'rgba(102, 168, 192, 0.12)';
      case 'bedroom':
        return 'rgba(164, 138, 178, 0.10)';
      case 'patio':
        return 'rgba(116, 176, 128, 0.12)';
      case 'counter':
      case 'bar':
        return 'rgba(196, 152, 106, 0.11)';
      case 'study':
      case 'stacks':
      case 'bank':
        return 'rgba(128, 146, 186, 0.11)';
      default:
        return 'rgba(182, 162, 132, 0.08)';
    }
  }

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
</script>

<div class="floorplan-wrap">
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
    </span>
  </div>

  <svg class="floorplan-svg" viewBox="0 0 {layout.width} {layout.height}" role="group" aria-label="Interior 2D floorplan">
    <defs>
      <pattern id="fp-grid" width="18" height="18" patternUnits="userSpaceOnUse">
        <path d="M 18 0 L 0 0 0 18" fill="none" stroke="rgba(164, 184, 214, 0.08)" stroke-width="0.6" />
      </pattern>
    </defs>

    <!-- Blueprint canvas -->
    <rect x="0" y="0" width={layout.width} height={layout.height} rx="7" fill="#121722" />
    <rect x="0" y="0" width={layout.width} height={layout.height} rx="7" fill="url(#fp-grid)" />

    <!-- Outer building shell -->
    <rect x="8" y="8" width={layout.width - 16} height={layout.height - 16} rx="4" fill="none" stroke="rgba(218, 224, 238, 0.34)" stroke-width="2" />
    <!-- Clickable Front Entrance Door (step outside / travel) -->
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
      <rect x="26" y={layout.height - 16} width="40" height="16" fill="transparent" />
      <line x1="34" y1={layout.height - 8} x2="58" y2={layout.height - 8} stroke="#121722" stroke-width="4" />
      <line x1="34" y1={layout.height - 8} x2="58" y2={layout.height - 8} stroke="#f0c064" stroke-width="1.5" stroke-dasharray="2.5 2" />
      <rect class="exit-pill" x="34" y={layout.height - 14.5} width="24" height="10.5" rx="5.25" fill="#1c2333" stroke="#f0c064" stroke-width="0.9" />
      <text x="46" y={layout.height - 7} text-anchor="middle" font-size="6.2" font-weight="800" fill="#f7d88b" pointer-events="none">Exit</text>
    </g>

    <!-- Rooms + Architectural Fixtures + Interactive Spots -->
    {#each layout.rooms as r (r.room.id)}
      {@const isActive = r.room.id === activeRoomId}
      {@const npcCount = isNpcInRoom(r)}
      {@const showDishes = dirtyDishes > 0 && (r.room.id === 'kitchen' || r.room.kind === 'kitchen')}
      {@const roomFurn = furnitureByRoom.get(r.room.id) ?? []}

      <g class="fp-room" class:active={isActive}>
        <!-- Clickable room floor -->
        <rect
          class="room-box"
          x={r.x}
          y={r.y}
          width={r.w}
          height={r.h}
          rx="3.5"
          fill={floorTint(r.room.kind, isActive)}
          stroke={isActive ? '#f0c064' : 'rgba(196, 206, 224, 0.32)'}
          stroke-width={isActive ? 1.8 : 1.1}
          role="button"
          tabindex="0"
          aria-label="Go to {r.room.name}{isActive ? ' (current room)' : ''}{npcCount ? `, ${npcCount} here` : ''}"
          aria-pressed={isActive}
          onclick={() => onSelectSpot(r.room.id)}
          onkeydown={(e) => handleKey(e, () => onSelectSpot(r.room.id))}
          onmouseenter={() => (hoverLabel = `Walk to ${r.room.name}`)}
          onmouseleave={() => (hoverLabel = null)}
        />

        <!-- Architectural mini-fixtures by room kind -->
        <g class="fixtures" pointer-events="none" opacity={isActive ? 0.68 : 0.42}>
          {#if r.room.kind === 'kitchen'}
            <path
              d="M {r.x + 5} {r.y + 5} H {r.x + r.w - 5} V {r.y + 16} H {r.x + 18} V {r.y + Math.min(r.h - 22, 42)} H {r.x + 5} Z"
              fill="rgba(210, 222, 236, 0.14)"
              stroke="rgba(210, 222, 236, 0.42)"
              stroke-width="0.8"
            />
            <circle cx={r.x + 30} cy={r.y + 8.5} r="1.9" fill="none" stroke="rgba(240, 192, 100, 0.85)" stroke-width="0.8" />
            <circle cx={r.x + 37} cy={r.y + 8.5} r="1.9" fill="none" stroke="rgba(240, 192, 100, 0.85)" stroke-width="0.8" />
            <circle cx={r.x + 30} cy={r.y + 13} r="1.5" fill="none" stroke="rgba(240, 192, 100, 0.7)" stroke-width="0.8" />
            <circle cx={r.x + 37} cy={r.y + 13} r="1.5" fill="none" stroke="rgba(240, 192, 100, 0.7)" stroke-width="0.8" />
            <rect
              x={r.x + r.w - 28}
              y={r.y + 7}
              width="16"
              height="7"
              rx="1.2"
              fill="rgba(110, 180, 210, 0.2)"
              stroke="rgba(210, 222, 236, 0.55)"
              stroke-width="0.7"
            />
            <!-- Built-in Refrigerator silhouette on left wall -->
            <rect
              x={r.x + 5}
              y={r.y + r.h - 32}
              width="14"
              height="16"
              rx="2"
              fill="rgba(128, 198, 228, 0.24)"
              stroke="rgba(168, 224, 246, 0.65)"
              stroke-width="0.85"
            />
          {:else if r.room.kind === 'bedroom'}
            <rect
              x={r.x + r.w - 56}
              y={r.y + 8}
              width="46"
              height="30"
              rx="2.5"
              fill="rgba(206, 186, 224, 0.15)"
              stroke="rgba(210, 222, 236, 0.46)"
              stroke-width="0.8"
            />
            <rect x={r.x + r.w - 22} y={r.y + 11} width="9" height="10" rx="1.4" fill="rgba(235, 240, 248, 0.3)" />
            <rect x={r.x + r.w - 22} y={r.y + 24} width="9" height="10" rx="1.4" fill="rgba(235, 240, 248, 0.3)" />
            <rect x={r.x + 8} y={r.y + 8} width="14" height="24" rx="1.5" fill="none" stroke="rgba(210, 222, 236, 0.38)" stroke-width="0.8" />
          {:else if r.room.kind === 'bathroom' || r.room.kind === 'locker'}
            <rect
              x={r.x + r.w - 32}
              y={r.y + 7}
              width="24"
              height="24"
              rx="2"
              fill="rgba(110, 190, 220, 0.14)"
              stroke="rgba(170, 220, 240, 0.5)"
              stroke-width="0.8"
            />
            <circle cx={r.x + r.w - 20} cy={r.y + 19} r="1.8" fill="rgba(170, 220, 240, 0.6)" />
            <ellipse
              cx={r.x + 20}
              cy={r.y + 17}
              rx="8.5"
              ry="5.2"
              fill="rgba(210, 232, 244, 0.14)"
              stroke="rgba(210, 222, 236, 0.46)"
              stroke-width="0.8"
            />
          {:else if r.room.kind === 'mats'}
            <!-- Tatami mat grid & bowing wall -->
            <rect
              x={r.x + 10}
              y={r.y + 10}
              width={r.w - 20}
              height={r.h - 24}
              rx="2"
              fill="rgba(130, 178, 128, 0.14)"
              stroke="rgba(168, 214, 164, 0.48)"
              stroke-width="0.9"
            />
            <line x1={r.x + r.w / 2} y1={r.y + 10} x2={r.x + r.w / 2} y2={r.y + r.h - 14} stroke="rgba(168, 214, 164, 0.28)" stroke-width="0.7" />
            <line
              x1={r.x + 10}
              y1={r.y + (r.h - 4) / 2}
              x2={r.x + r.w - 10}
              y2={r.y + (r.h - 4) / 2}
              stroke="rgba(168, 214, 164, 0.28)"
              stroke-width="0.7"
            />
          {:else if r.room.kind === 'ring'}
            <!-- Hanging heavy bags + raised boxing ring -->
            <circle
              cx={r.x + r.w * 0.24}
              cy={r.y + r.h * 0.36}
              r="4.5"
              fill="rgba(220, 118, 96, 0.35)"
              stroke="rgba(240, 166, 138, 0.65)"
              stroke-width="0.8"
            />
            <circle
              cx={r.x + r.w * 0.24}
              cy={r.y + r.h * 0.62}
              r="4.5"
              fill="rgba(220, 118, 96, 0.35)"
              stroke="rgba(240, 166, 138, 0.65)"
              stroke-width="0.8"
            />
            <rect
              x={r.x + r.w * 0.52}
              y={r.y + 14}
              width={r.w * 0.38}
              height={r.h - 32}
              rx="2"
              fill="rgba(232, 184, 108, 0.12)"
              stroke="rgba(232, 184, 108, 0.62)"
              stroke-width="1.1"
            />
          {:else if r.room.kind === 'studio'}
            <!-- Yoga & stretch mats + mirror wall -->
            <line x1={r.x + 10} y1={r.y + 6} x2={r.x + r.w - 10} y2={r.y + 6} stroke="rgba(168, 224, 246, 0.65)" stroke-width="1.5" />
            <rect
              x={r.x + 14}
              y={r.y + 20}
              width="22"
              height="10"
              rx="1.5"
              fill="rgba(182, 152, 224, 0.2)"
              stroke="rgba(202, 182, 240, 0.52)"
              stroke-width="0.7"
            />
            <rect
              x={r.x + 14}
              y={r.y + 36}
              width="22"
              height="10"
              rx="1.5"
              fill="rgba(182, 152, 224, 0.2)"
              stroke="rgba(202, 182, 240, 0.52)"
              stroke-width="0.7"
            />
          {:else if r.room.kind === 'counter' || r.room.kind === 'bar'}
            <rect
              x={r.x + 12}
              y={r.y + 16}
              width={Math.max(30, r.w - 24)}
              height="14"
              rx="2.5"
              fill="rgba(218, 176, 126, 0.18)"
              stroke="rgba(218, 176, 126, 0.52)"
              stroke-width="0.8"
            />
          {:else if r.room.kind === 'patio'}
            <circle cx={r.x + 12} cy={r.y + 12} r="4.2" fill="rgba(120, 198, 134, 0.4)" />
            <circle cx={r.x + r.w - 12} cy={r.y + 12} r="4.2" fill="rgba(120, 198, 134, 0.4)" />
          {:else if r.room.kind === 'study' || r.room.kind === 'stacks' || r.room.kind === 'bank'}
            <rect
              x={r.x + 8}
              y={r.y + 8}
              width={Math.max(24, r.w - 16)}
              height="7"
              rx="1.2"
              fill="rgba(168, 186, 220, 0.2)"
              stroke="rgba(196, 210, 236, 0.42)"
              stroke-width="0.7"
            />
          {:else if r.room.kind === 'aisles' || r.room.kind === 'shop'}
            <rect
              x={r.x + 14}
              y={r.y + 16}
              width={Math.max(24, r.w - 28)}
              height="9"
              rx="1.5"
              fill="rgba(210, 222, 236, 0.14)"
              stroke="rgba(210, 222, 236, 0.4)"
              stroke-width="0.7"
            />
            <rect
              x={r.x + 14}
              y={r.y + 38}
              width={Math.max(24, r.w - 28)}
              height="9"
              rx="1.5"
              fill="rgba(210, 222, 236, 0.14)"
              stroke="rgba(210, 222, 236, 0.4)"
              stroke-width="0.7"
            />
          {:else}
            <rect
              x={r.x + 12}
              y={r.y + 14}
              width={Math.min(72, r.w - 24)}
              height={Math.min(48, r.h - 38)}
              rx="3"
              fill="rgba(216, 196, 162, 0.07)"
              stroke="rgba(216, 196, 162, 0.24)"
              stroke-width="0.7"
              stroke-dasharray="2.5 2.5"
            />
          {/if}
        </g>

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
              onSelectSpot(r.room.id, sp.spot.id);
            }}
            onkeydown={(e) => handleKey(e, () => onSelectSpot(r.room.id, sp.spot.id))}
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
              <text
                class="spot-tag"
                x={sp.x}
                y={sp.y + 13.5}
                text-anchor="middle"
                font-size="6.4"
                font-weight={isHere ? '700' : '600'}
                fill={isHere ? '#f7d88b' : 'rgba(208, 218, 234, 0.78)'}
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
          <g pointer-events="none">
            <rect x={r.x + r.w - 42} y={r.y + r.h - 19} width="37" height="12" rx="6" fill="rgba(232, 120, 92, 0.92)" />
            <text x={r.x + r.w - 23.5} y={r.y + r.h - 10.7} text-anchor="middle" font-size="6.8" font-weight="800" fill="#141820">
              Sink {dirtyDishes}
            </text>
          </g>
        {/if}

        <!-- Room label -->
        <text
          class="room-label"
          x={r.x + 7}
          y={r.y + r.h - 6.5}
          font-size="8.6"
          font-weight={isActive ? '800' : '600'}
          fill={isActive ? '#f7d88b' : '#cbd4e4'}
          pointer-events="none"
        >
          {compactLabel(r.room.name, r.w)}
        </text>
      </g>
    {/each}

    <!-- Connecting doorways drawn over shared room walls -->
    {#each layout.rooms as r (r.room.id + ':doors')}
      {#each r.doors as d, di (di)}
        {#if d.horizontal}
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
      <g class="player-pin" pointer-events="none">
        <circle cx={playerPos.x} cy={playerPos.y} r="10.2" fill="rgba(240, 192, 100, 0.16)" stroke="#f0c064" stroke-width="0.9" opacity="0.72" />
        <circle cx={playerPos.x} cy={playerPos.y} r="5.6" fill="#f0c064" stroke="#121722" stroke-width="1.5" />
        <rect x={tagLeft ? playerPos.x - 31 : playerPos.x + 8} y={playerPos.y - 5.8} width="23" height="11.5" rx="5.75" fill="#f0c064" />
        <text
          x={tagLeft ? playerPos.x - 19.5 : playerPos.x + 19.5}
          y={playerPos.y + 2.3}
          text-anchor="middle"
          font-size="6.8"
          font-weight="800"
          fill="#141822"
        >
          You
        </text>
      </g>
    {/if}
  </svg>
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
  .floorplan-wrap {
    flex: none;
    padding: 0.45rem 0.9rem 0.55rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
    display: grid;
    gap: 0.35rem;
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
    max-width: 44rem;
    height: auto;
    display: block;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: #121722;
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
    color: #171b24;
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
    .fp-caption {
      font-size: 0.7rem;
    }
  }
</style>
