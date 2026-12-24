<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { isAdultHooksAllowed, roomsOfPlace } from '@lifesim/bundled';
  import { ADULT_AGE } from '@lifesim/engine';
  import { currentArtStyle } from '../../lib/art-style.svelte';
  import {
    createMotionCadenceStepper,
    MOTION_CADENCE_OPTIONS,
    resolveEffectiveCadencePolicy,
    type CadenceOverride,
  } from '../../lib/presentation/motion-cadence';
  import { evaluateRig2DFrame } from '../../lib/rig2d/rig2d-skeleton';
  import { paintRigActor } from '../../lib/rig2d/rig2d-puppet';
  import { illustrationForFlatStyle } from '../../lib/rig2d/illustration';
  import { resolveRenderStyleFromRender } from '../../lib/rig3d/render-styles';
  import { computeWalkMoveVector } from '../../lib/world/walk-input';
  import { typingIn } from '../../lib/keys';
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import { buildRoomActivityStations, findNearestActivityStation, type ActivityStation } from '../../lib/world/activity-stations';
  import { WorldController } from '../../lib/world/world-controller';
  import ModHudOverlay from '../ModHudOverlay.svelte';
  import { applyWorldStyleFinish2D, drawSideBackdrop2D } from './world-backdrop-2d';
  import { applyProjectedHandTargetsToRig2DFrame, worldChoreographySession } from '../../lib/rig3d/choreography';
  import { registerWorldChoreographyProbe, resolveWorldStage2DSideActors } from './world-choreography-bridge';
  import { dispatchWorldStation } from './world-station-dispatch';
  import {
    hitTestWorldActor2D,
    projectWorldStageSnapshot,
    readSavedDressState,
    roomMeterToSideScreen,
    safeWorldDressState,
    setSavedDressState,
    type WorldActorHit2D,
    type WorldDressState,
    type WorldStageActor,
  } from './world-stage-state';

  let {
    modalOpen = false,
    onInspectNpc,
  }: {
    modalOpen?: boolean;
    onInspectNpc?: (npcId: string) => void;
  } = $props();

  const art = $derived(currentArtStyle());
  const activeRenderStyle = $derived(resolveRenderStyleFromRender(art.render));
  let cadenceOverride = $state<CadenceOverride>('auto');
  const effectiveMotionPolicy = $derived(resolveEffectiveCadencePolicy(activeRenderStyle.motion, cadenceOverride));
  const effectiveCadence = $derived(effectiveMotionPolicy.cadence);
  const motionStepper = createMotionCadenceStepper();

  const adultAllowed = $derived.by(() => {
    session.version;
    return isAdultHooksAllowed(session.game?.player.age ?? 0);
  });

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  const activeWear = $derived.by<WorldDressState>(() => {
    session.version;
    return safeWorldDressState(readSavedDressState(session.game), session.game?.player.age, adultAllowed);
  });
  function changeWear(next: WorldDressState) {
    const safe = safeWorldDressState(next, session.game?.player.age, adultAllowed);
    session.mutate((game) => setSavedDressState(game, safe));
    worldCtrl?.setWearMode(safe);
    dirty = true;
    lastSig = '';
  }
  let activeRoomId = $state('');
  const placeName = $derived.by(() => {
    session.version;
    const g = session.game;
    return (g && g.world.places[g.player.location]?.name) || 'World';
  });
  let nearestStation = $state<ActivityStation | null>(null);
  let statusNotice = $state<string | null>(null);
  let selectedNpcId = $state<string | null>(null);
  let joystickActive = $state(false);
  let joystickVec = $state({ x: 0, y: 0 });
  let joyOrigin = { x: 0, y: 0 };

  const keysHeld = { forward: false, backward: false, left: false, right: false, sprint: false };
  let worldCtrl: WorldController | null = null;
  let boundGame: typeof session.game = null;
  let builtZoneId = '';
  let stations: ActivityStation[] = [];
  let actorHits: WorldActorHit2D[] = [];
  let stationHits: { id: string; label: string; x: number; y: number; r: number; station: ActivityStation }[] = [];
  let portalHits: {
    id: string;
    label: string;
    kind: 'travel' | 'door' | 'exit';
    targetRoomId?: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }[] = [];
  let pendingStationId: string | null = null;
  let pendingPortalId: string | null = null;
  let hoveredStationId = $state<string | null>(null);
  let hoveredPortalId = $state<string | null>(null);
  let hoveredAny = $state(false);
  let rafId = 0;
  let dirty = true;
  let lastSig = '';
  let cameraX = 0;
  let choreoActiveLabel = $state<string | null>(null);
  let unsubChoreo: (() => void) | null = null;
  let unregChoreoProbe: (() => void) | null = null;

  $effect(() => {
    void art.id;
    void activeRenderStyle.id;
    void effectiveCadence;
    void activeWear;
    dirty = true;
    lastSig = '';
  });

  const roomsInPlace = $derived.by(() => {
    session.version;
    const g = session.game;
    const place = g ? g.world.places[g.player.location] : undefined;
    return place ? roomsOfPlace(place) : [];
  });

  function useStation(st: ActivityStation) {
    dispatchWorldStation(worldCtrl, st, {
      onNotice: (msg) => {
        statusNotice = msg;
      },
    });
  }

  function handlePointerMove(e: PointerEvent) {
    if (!canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const npcHit = hitTestWorldActor2D(px, py, actorHits);
    if (npcHit && npcHit.kind === 'npc') {
      hoveredStationId = null;
      hoveredPortalId = null;
      hoveredAny = true;
      return;
    }
    const stHit = stationHits.find((s) => Math.hypot(px - s.x, py - s.y) <= s.r);
    if (stHit) {
      if (hoveredStationId !== stHit.id) dirty = true;
      hoveredStationId = stHit.id;
      hoveredPortalId = null;
      hoveredAny = true;
      return;
    }
    const pHit = portalHits.find((p) => Math.abs(px - p.x) <= p.w / 2 && py >= p.y - p.h && py <= p.y);
    if (pHit) {
      if (hoveredPortalId !== pHit.id) dirty = true;
      hoveredPortalId = pHit.id;
      hoveredStationId = null;
      hoveredAny = true;
      return;
    }
    if (hoveredStationId || hoveredPortalId) dirty = true;
    hoveredStationId = null;
    hoveredPortalId = null;
    hoveredAny = false;
  }

  function handleCanvasClick(e: MouseEvent) {
    if (!canvasEl || !worldCtrl) return;
    const rect = canvasEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const player = worldCtrl.getPlayer();
    const hit = hitTestWorldActor2D(px, py, actorHits);
    if (hit && hit.kind === 'npc') {
      pendingStationId = null;
      pendingPortalId = null;
      selectedNpcId = hit.id;
      const npc = worldCtrl.getNpcsInRoom().find((n) => n.id === hit.id);
      if (npc) worldCtrl.setWalkTarget(npc.x, npc.z);
      if (onInspectNpc) onInspectNpc(hit.id);
      else ui.open('person', null, { id: hit.id });
      dirty = true;
      return;
    }
    const stHit = stationHits.find((s) => Math.hypot(px - s.x, py - s.y) <= s.r);
    if (stHit) {
      pendingPortalId = null;
      if (Math.hypot(player.x - stHit.station.x, player.z - stHit.station.z) <= stHit.station.radiusM + 0.35) {
        pendingStationId = null;
        useStation(stHit.station);
      } else {
        pendingStationId = stHit.id;
        worldCtrl.setWalkTarget(stHit.station.x, stHit.station.z);
      }
      dirty = true;
      return;
    }
    const pHit = portalHits.find((p) => Math.abs(px - p.x) <= p.w / 2 && py >= p.y - p.h && py <= p.y);
    if (pHit) {
      pendingStationId = null;
      if (pHit.kind === 'door' && pHit.targetRoomId) {
        session.mutate(() => worldCtrl?.enterRoomById(pHit.targetRoomId!));
        statusNotice = `Entered ${pHit.label}`;
        dirty = true;
      } else {
        ui.open('act', null, { path: ['Go'] });
      }
      return;
    }
    pendingStationId = null;
    pendingPortalId = null;
    // Map click x/y back to room bounds
    const zone = worldCtrl.getZone();
    const usableW = Math.max(120, rect.width * 0.86);
    const leftPad = (rect.width - usableW) * 0.5;
    const floorTop = rect.height * 0.64;
    const floorBot = rect.height * 0.91;
    const nx = Math.max(0, Math.min(1, (px + cameraX * 0.35 - leftPad) / usableW));
    const nz = Math.max(0, Math.min(1, (py - floorTop) / Math.max(1, floorBot - floorTop)));
    const tx = zone.bounds.minX + nx * (zone.bounds.maxX - zone.bounds.minX);
    const tz = zone.bounds.minZ + nz * (zone.bounds.maxZ - zone.bounds.minZ);
    worldCtrl.setWalkTarget(tx, tz);
    dirty = true;
  }

  function clearHeldKeys() {
    keysHeld.forward = false;
    keysHeld.backward = false;
    keysHeld.left = false;
    keysHeld.right = false;
    keysHeld.sprint = false;
    joystickActive = false;
    joystickVec = { x: 0, y: 0 };
  }

  $effect(() => {
    if (modalOpen) clearHeldKeys();
  });

  $effect(() => {
    if (!statusNotice) return;
    const t = setTimeout(() => {
      statusNotice = null;
    }, 4000);
    return () => clearTimeout(t);
  });

  function onKeyDown(e: KeyboardEvent) {
    if (modalOpen || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target) || document.querySelector('dialog:modal')) return;
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') keysHeld.forward = true;
    else if (k === 's' || e.key === 'ArrowDown') keysHeld.backward = true;
    else if (k === 'a' || e.key === 'ArrowLeft') keysHeld.left = true;
    else if (k === 'd' || e.key === 'ArrowRight') keysHeld.right = true;
    else if (e.key === 'Shift') keysHeld.sprint = true;
    else if (k === 'e' && nearestStation) {
      e.preventDefault();
      useStation(nearestStation);
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') keysHeld.forward = false;
    else if (k === 's' || e.key === 'ArrowDown') keysHeld.backward = false;
    else if (k === 'a' || e.key === 'ArrowLeft') keysHeld.left = false;
    else if (k === 'd' || e.key === 'ArrowRight') keysHeld.right = false;
    else if (e.key === 'Shift') keysHeld.sprint = false;
  }

  function onJoyPointerDown(e: PointerEvent) {
    joystickActive = true;
    joyOrigin = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onJoyPointerMove(e: PointerEvent) {
    if (!joystickActive) return;
    const maxR = 32;
    const dx = e.clientX - joyOrigin.x;
    const dy = e.clientY - joyOrigin.y;
    const mag = Math.hypot(dx, dy);
    const scale = mag > maxR ? maxR / mag : 1;
    joystickVec = { x: (dx * scale) / maxR, y: (dy * scale) / maxR };
  }
  function onJoyPointerUp() {
    joystickActive = false;
    joystickVec = { x: 0, y: 0 };
  }

  function drawActorLabel(ctx: CanvasRenderingContext2D, actor: WorldStageActor, x: number, y: number, selected: boolean) {
    const label = actor.shortName.slice(0, 18);
    ctx.save();
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    const tw = Math.max(36, ctx.measureText(label).width + 12);
    ctx.fillStyle = actor.isPlayer ? 'rgba(245, 158, 11, 0.94)' : selected ? 'rgba(251, 191, 36, 0.96)' : 'rgba(20, 22, 29, 0.86)';
    ctx.beginPath();
    ctx.roundRect?.(x - tw / 2, y - 9, tw, 18, 9);
    ctx.fill();
    ctx.fillStyle = actor.isPlayer || selected ? '#14161d' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
  }

  onMount(() => {
    if (!canvasEl || !session.game) return;
    boundGame = session.game;
    worldCtrl = new WorldController(session.game, activeWear);
    choreoActiveLabel = worldChoreographySession.active ? (worldChoreographySession.graph?.label ?? 'Activity') : null;
    unsubChoreo = worldChoreographySession.subscribe(() => {
      choreoActiveLabel = worldChoreographySession.active ? (worldChoreographySession.graph?.label ?? 'Activity') : null;
      dirty = true;
      lastSig = '';
    });
    unregChoreoProbe = registerWorldChoreographyProbe(
      () => session.game,
      () => worldCtrl,
    );

    let lastMs = performance.now();
    let elapsed = 0;
    let animElapsed = 0;
    let lastDrawMs = 0;
    let lastDrawCostMs = 0;

    const loop = (nowMs: number) => {
      rafId = requestAnimationFrame(loop);
      if (document.hidden || modalOpen || !canvasEl || !session.game) {
        lastMs = nowMs;
        return;
      }
      const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      elapsed += rawDt;

      if (session.game !== boundGame) {
        boundGame = session.game;
        worldCtrl = new WorldController(session.game, activeWear);
        builtZoneId = '';
        dirty = true;
      }
      if (!worldCtrl) return;
      worldCtrl.setWearMode(activeWear);
      worldCtrl.syncFromGame(false);
      const zone = worldCtrl.getZone();
      if (zone.zoneId !== builtZoneId) {
        builtZoneId = zone.zoneId;
        activeRoomId = zone.room.id;
        const place = session.game.world.places[session.game.player.location];
        stations = place ? buildRoomActivityStations(place, zone.room, zone) : [];
        dirty = true;
      }

      const walk = computeWalkMoveVector(keysHeld, joystickVec, 0);
      const stepRes = worldCtrl.step(rawDt, { moveX: walk.moveX, moveZ: walk.moveZ, sprint: walk.sprint });
      const portal = stepRes.portalTriggered;
      if (portal?.kind === 'door' && portal.targetRoomId) {
        const targetId = portal.targetRoomId;
        session.mutate(() => worldCtrl?.enterRoomById(targetId));
        statusNotice = `Entered ${portal.label.replace(/^To /, '')}`;
        dirty = true;
      } else if (portal?.kind === 'exit') {
        ui.open('act', null, { path: ['Go'] });
      }
      const player = worldCtrl.getPlayer();
      nearestStation = findNearestActivityStation(stations, player.x, player.z, 1.55);
      if (pendingStationId) {
        const st = stations.find((s) => s.id === pendingStationId);
        if (!st) pendingStationId = null;
        else if (Math.hypot(player.x - st.x, player.z - st.z) <= st.radiusM + 0.25) {
          pendingStationId = null;
          useStation(st);
        }
      }

      const cw = Math.max(240, canvasEl.clientWidth);
      const ch = Math.max(200, canvasEl.clientHeight);
      const dpr = cw < 640 ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.round(cw * dpr);
      const targetH = Math.round(ch * dpr);
      const resized = canvasEl.width !== targetW || canvasEl.height !== targetH;
      if (resized) {
        canvasEl.width = targetW;
        canvasEl.height = targetH;
      }

      const cad = motionStepper.step(rawDt, elapsed, effectiveMotionPolicy);
      animElapsed = cad.animElapsed;

      const sig = [
        zone.zoneId,
        activeRenderStyle.id,
        effectiveCadence,
        activeWear,
        cw,
        ch,
        player.x.toFixed(2),
        player.z.toFixed(2),
        player.yawRad.toFixed(2),
        player.locomotion,
        selectedNpcId ?? '',
        session.version,
      ].join('|');

      if (!dirty && !resized && !stepRes.moved && sig === lastSig) {
        const minIdleGapMs = Math.max(90, lastDrawCostMs * 2.5);
        if (!cad.advanced || nowMs - lastDrawMs < minIdleGapMs) return;
      }
      const drawT0 = performance.now();
      dirty = false;
      lastSig = sig;

      const targetCamX = Math.max(-cw * 0.14, Math.min(cw * 0.14, player.x * 26));
      cameraX += (targetCamX - cameraX) * Math.min(1, rawDt * 8);

      const snap = projectWorldStageSnapshot({
        game: session.game,
        zone,
        playerActor: player,
        secondaryActors: worldCtrl.getNpcsInRoom(),
        stations,
        artStyle: art,
        wearMode: activeWear,
        adultAllowed,
        selectedNpcId,
        cadenceOverride,
      });

      const ctx = canvasEl.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      drawSideBackdrop2D({
        ctx,
        width: cw,
        height: ch,
        theme: snap.roomTheme,
        templateKind: snap.templateKind,
        sky: snap.sky,
        daylight01: snap.daylight01,
        bounds: snap.bounds,
        landmarks: snap.landmarks,
        portals: snap.portals,
        hoveredStationId,
        activeStationId: nearestStation?.id ?? null,
        hoveredPortalId,
        cameraOffsetX: cameraX,
      });

      const horizonY = ch * 0.63;
      const nextPortalHits: typeof portalHits = [];
      const pendingBubbles: { text: string; x: number; y: number; accent: boolean }[] = [];
      if (!snap.roomTheme.isOutdoor) {
        for (const p of snap.portals) {
          const pp = roomMeterToSideScreen(p.x, snap.bounds.minZ, snap.bounds, cw, ch, cameraX);
          const lbl = p.kind === 'exit' ? 'Exit' : p.label.replace(/^To /, '');
          nextPortalHits.push({ id: p.id, label: lbl, kind: p.kind, targetRoomId: p.targetRoomId, x: pp.sx, y: horizonY, w: 54, h: 98 });
          if (hoveredPortalId === p.id) pendingBubbles.push({ text: `→ ${lbl}`, x: pp.sx, y: horizonY - 104, accent: true });
        }
      }
      portalHits = nextPortalHits;

      // Station beacon rings + hit areas
      const nextStationHits: typeof stationHits = [];
      for (const st of snap.stations) {
        const p = roomMeterToSideScreen(st.x, st.z, snap.bounds, cw, ch, cameraX);
        const isActive = nearestStation?.id === st.id;
        const isHovered = hoveredStationId === st.id;
        ctx.save();
        ctx.strokeStyle = isActive || isHovered ? '#f59e0b' : 'rgba(255,255,255,0.45)';
        ctx.lineWidth = isActive || isHovered ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.ellipse(p.sx, p.sy, 22 * p.depthScale, 7 * p.depthScale, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        nextStationHits.push({ id: st.id, label: st.label, x: p.sx, y: p.sy - 24 * p.depthScale, r: 36 * p.depthScale, station: st });
        if (isHovered || isActive) {
          pendingBubbles.push({ text: isActive ? `[E] ${st.label}` : st.label, x: p.sx, y: p.sy - 56 * p.depthScale, accent: isActive });
        }
      }
      stationHits = nextStationHits;

      // Depth-sorted real Phase B/C 2D rigged actors
      const illustration = illustrationForFlatStyle('auto', art.render);
      const nextHits: WorldActorHit2D[] = [];
      const pendingLabels: { actor: WorldStageActor; x: number; y: number; selected: boolean }[] = [];
      const sideItems = resolveWorldStage2DSideActors(snap.actors, snap.bounds, cw, ch, cameraX, rawDt, zone.room.id);
      for (const item of sideItems) {
        const { actor, sx, sy, figureH, yawDeg, bodyLoop, projected } = item;
        const baseFrame = evaluateRig2DFrame({
          actorId: actor.id,
          pose: actor.pose,
          palette: actor.palette,
          stageWidth: cw,
          stageHeight: ch,
          centerX: sx,
          groundY: sy,
          figureHeightPx: figureH,
          yawDeg,
          representationMode: activeRenderStyle.bodyShape.chibiMode ? 'chibi' : 'anime',
          showVitalsFx: true,
          elapsedSeconds: animElapsed,
          animationState: { bodyLoop },
        });
        const frame = projected ? applyProjectedHandTargetsToRig2DFrame(baseFrame, projected) : baseFrame;
        paintRigActor(
          ctx,
          frame,
          {
            actorId: actor.id,
            label: actor.shortName,
            pose: actor.pose,
            palette: actor.palette,
            actorAge: actor.age,
            yawDeg,
            illustration,
            animationState: { bodyLoop },
          },
          art,
          1,
        );
        const headY = frame.joints.head?.y ?? sy - figureH * 0.85;
        const tagY = Math.max(46, headY - (frame.headRadiusPx || 18) - 14);
        pendingLabels.push({ actor, x: sx, y: tagY, selected: actor.id === selectedNpcId });
        nextHits.push({
          id: actor.id,
          kind: actor.kind,
          x: sx,
          y: sy - figureH * 0.46,
          radiusX: Math.max(24, figureH * 0.24),
          radiusY: Math.max(40, figureH * 0.52),
        });
      }
      actorHits = nextHits;

      applyWorldStyleFinish2D(canvasEl, snap.renderStyle.surface.overlayPass, cw, ch, activeRenderStyle.bodyShape.chibiMode ? 'chibi' : 'auto');
      // Draw crisp actor nameplates and in-world action bubbles AFTER pixel/style pass.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const b of pendingBubbles) {
        ctx.save();
        ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
        const tw = Math.max(46, ctx.measureText(b.text).width + 14);
        ctx.fillStyle = b.accent ? 'rgba(245, 158, 11, 0.96)' : 'rgba(20, 22, 29, 0.9)';
        ctx.beginPath();
        ctx.roundRect?.(b.x - tw / 2, b.y - 10, tw, 20, 10);
        ctx.fill();
        ctx.fillStyle = b.accent ? '#14161d' : '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.text, b.x, b.y + 0.5);
        ctx.restore();
      }
      for (const lbl of pendingLabels) {
        drawActorLabel(ctx, lbl.actor, lbl.x, lbl.y, lbl.selected);
      }
      lastDrawMs = nowMs;
      lastDrawCostMs = performance.now() - drawT0;
    };
    rafId = requestAnimationFrame(loop);
  });

  onDestroy(() => {
    unsubChoreo?.();
    unregChoreoProbe?.();
    cancelAnimationFrame(rafId);
  });
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} onblur={clearHeldKeys} />

<section
  class="side-stage"
  aria-label="Interactive 2D Side-Scroller World"
  data-testid="world-stage-side-2d"
  data-world-mode="side-2d"
  data-rig-style={activeRenderStyle.id}
  data-rig-cadence={effectiveCadence}
>
  <canvas
    bind:this={canvasEl}
    class="side-canvas"
    class:pointer={hoveredAny}
    onclick={handleCanvasClick}
    onpointermove={handlePointerMove}
    onpointerleave={() => {
      hoveredStationId = null;
      hoveredPortalId = null;
      hoveredAny = false;
      dirty = true;
    }}
  ></canvas>

  <div class="hud-bar">
    <div class="hud-left">
      <h1 class="stage-title">
        <button type="button" class="title-btn" onclick={(e) => ui.open('place', e.currentTarget)}>{placeName}</button>
      </h1>
      {#if roomsInPlace.length > 1}
        <div class="pill-row" role="group" aria-label="Rooms">
          {#each roomsInPlace as r (r.id)}
            <button
              type="button"
              class:active={activeRoomId === r.id}
              onclick={() => {
                session.mutate(() => worldCtrl?.enterRoomById(r.id));
                dirty = true;
              }}
            >
              {r.name}
            </button>
          {/each}
        </div>
      {/if}
    </div>
    <div class="hud-right">
      {#if choreoActiveLabel}
        <button type="button" class="hud-btn" data-world-choreo-stop onclick={() => worldChoreographySession.stop()}>
          End: {choreoActiveLabel}
        </button>
      {/if}
      <select class="hud-select" aria-label="Motion cadence" bind:value={cadenceOverride}>
        {#each MOTION_CADENCE_OPTIONS as opt (opt.id)}
          <option value={opt.id}>{opt.shortLabel}</option>
        {/each}
      </select>
      {#if adultAllowed}
        <select
          class="hud-select"
          aria-label="Presentation"
          value={activeWear}
          onchange={(e) => changeWear(e.currentTarget.value as WorldDressState)}
        >
          <option value="clothed">Clothed</option>
          <option value="basewear">Loungewear</option>
          <option value="uncensored">Uncensored (18+)</option>
        </select>
      {/if}
    </div>
  </div>

  {#if nearestStation}
    <div class="interact-banner" data-testid="side-station-prompt">
      <span>Near <strong>{nearestStation.label}</strong></span>
      <button type="button" class="primary" onclick={() => nearestStation && useStation(nearestStation)}>Use</button>
    </div>
  {/if}
  {#if statusNotice}<div class="toast">{statusNotice}</div>{/if}

  <div
    class="joystick"
    role="application"
    aria-label="Movement joystick"
    onpointerdown={onJoyPointerDown}
    onpointermove={onJoyPointerMove}
    onpointerup={onJoyPointerUp}
    onpointercancel={onJoyPointerUp}
  >
    <div class="joy-knob" style:transform={`translate(${joystickVec.x * 20}px, ${joystickVec.y * 20}px)`}></div>
  </div>

  <ModHudOverlay surface="world" actorId={session.game?.player.id} age={session.game?.player.age ?? ADULT_AGE} />
</section>

<style>
  .side-stage {
    position: relative;
    flex: 1;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: #151926;
  }
  .side-canvas {
    width: 100%;
    height: 100%;
    display: block;
    cursor: default;
  }
  .side-canvas.pointer {
    cursor: pointer;
  }
  .hud-bar {
    position: absolute;
    top: 0.45rem;
    left: 0.45rem;
    right: 0.45rem;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.4rem;
    pointer-events: none;
  }
  .hud-left,
  .hud-right {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.28rem;
    pointer-events: auto;
  }
  .hud-left {
    flex-direction: column;
    align-items: flex-start;
    min-width: 0;
  }
  .stage-title {
    margin: 0;
    line-height: 1.1;
  }
  .title-btn {
    font-family: var(--story);
    font-size: 0.96rem;
    font-weight: 700;
    color: #f8fafc;
    background: rgba(15, 23, 42, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.2);
    border-radius: 7px;
    padding: 0.18rem 0.5rem;
    cursor: pointer;
  }
  .pill-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.24rem;
  }
  .pill-row button,
  .hud-select {
    font-size: 0.7rem;
    padding: 0.2rem 0.46rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(15, 23, 42, 0.8);
    color: #f1f5f9;
    cursor: pointer;
  }
  .pill-row button.active,
  button.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .interact-banner {
    position: absolute;
    bottom: 0.65rem;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 0.5rem;
    background: color-mix(in srgb, var(--sunken) 92%, transparent);
    color: var(--paper);
    border: 1px solid var(--sodium);
    border-radius: 9px;
    padding: 0.36rem 0.65rem;
    font-size: 0.78rem;
  }
  .interact-banner button {
    padding: 0.22rem 0.55rem;
    border-radius: 6px;
    border: 0;
    cursor: pointer;
  }
  .toast {
    position: absolute;
    bottom: 3.1rem;
    left: 50%;
    transform: translateX(-50%);
    background: color-mix(in srgb, var(--sunken) 92%, transparent);
    color: var(--paper);
    border: 1px solid var(--line);
    padding: 0.26rem 0.6rem;
    border-radius: 7px;
    font-size: 0.74rem;
    pointer-events: none;
  }
  .joystick {
    position: absolute;
    bottom: 0.65rem;
    left: 0.65rem;
    width: 80px;
    height: 80px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.28);
    display: grid;
    place-items: center;
    touch-action: none;
  }
  .joy-knob {
    width: 36px;
    height: 36px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--sodium) 85%, transparent);
  }
  @media (hover: hover) and (pointer: fine) {
    .joystick {
      display: none;
    }
  }
  @media (max-width: 640px) {
    .pill-row {
      flex-wrap: nowrap;
      overflow-x: auto;
      max-width: calc(100vw - 8rem);
      scrollbar-width: none;
    }
    .interact-banner {
      bottom: 3.3rem;
      left: 5.75rem;
      right: 0.5rem;
      transform: none;
      justify-content: space-between;
    }
  }
</style>
