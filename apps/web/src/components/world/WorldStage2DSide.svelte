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
  import { evaluateRig2DFrame, illustrationForFlatStyle, paintRigActor } from '../../lib/rig2d';
  import { resolveRenderStyleFromRender } from '../../lib/rig3d/render-styles';
  import { computeWalkMoveVector } from '../../lib/rig3d/world-camera';
  import { typingIn } from '../../lib/keys';
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import {
    buildRoomActivityStations,
    findNearestActivityStation,
    launchActivityStation,
    seatActorAtStation,
    type ActivityStation,
  } from '../../lib/world/activity-stations';
  import { AICompanionManager } from '../../lib/world/ai-companions';
  import { WorldController } from '../../lib/world/world-controller';
  import ModHudOverlay from '../ModHudOverlay.svelte';
  import { applyWorldStyleFinish2D, drawSideBackdrop2D } from './world-backdrop-2d';
  import {
    hitTestWorldActor2D,
    projectWorldStageSnapshot,
    roomMeterToSideScreen,
    type WorldActorHit2D,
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
    return isAdultHooksAllowed(ADULT_AGE);
  });

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let activeWear = $state<'clothed' | 'basewear' | 'uncensored'>('clothed');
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
  const companionMgr = new AICompanionManager();
  let worldCtrl: WorldController | null = null;
  let boundGame: typeof session.game = null;
  let builtZoneId = '';
  let stations: ActivityStation[] = [];
  let actorHits: WorldActorHit2D[] = [];
  let rafId = 0;
  let dirty = true;
  let lastSig = '';
  let cameraX = 0;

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
    if (!session.game || !worldCtrl) return;
    seatActorAtStation(worldCtrl, st);
    if (st.kind === 'cooking') {
      ui.open('kitchen', null);
      return;
    }
    if (st.kind === 'workout') {
      ui.open('train', null);
      return;
    }
    session.mutate((game) => {
      launchActivityStation(game, st, { companionId: null, multiplayerRoomId: null });
    });
  }

  function handleCanvasClick(e: MouseEvent) {
    if (!canvasEl || !worldCtrl) return;
    const rect = canvasEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const hit = hitTestWorldActor2D(px, py, actorHits);
    if (hit && hit.kind === 'npc') {
      selectedNpcId = hit.id;
      const npc = worldCtrl.getNpcsInRoom().find((n) => n.id === hit.id);
      if (npc) worldCtrl.setWalkTarget(npc.x, npc.z);
      if (onInspectNpc) onInspectNpc(hit.id);
      else ui.open('person', null, { id: hit.id });
      dirty = true;
      return;
    }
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
    ctx.fillStyle = actor.isPlayer ? 'rgba(56, 189, 248, 0.92)' : selected ? 'rgba(251, 191, 36, 0.94)' : 'rgba(15, 23, 42, 0.8)';
    ctx.beginPath();
    ctx.roundRect?.(x - tw / 2, y - 9, tw, 18, 9);
    ctx.fill();
    ctx.fillStyle = actor.isPlayer || selected ? '#0f172a' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
  }

  onMount(() => {
    if (!canvasEl || !session.game) return;
    boundGame = session.game;
    worldCtrl = new WorldController(session.game, activeWear);
    companionMgr.setCount(0, worldCtrl.getZone());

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
      const stepRes = worldCtrl.step(rawDt, { moveX: walk.moveX, moveZ: walk.moveZ, sprint: walk.sprint }, (portal) => {
        if (portal.kind === 'door' && portal.targetRoomId) {
          session.version++;
          statusNotice = `Entered ${portal.label.replace(/^To /, '')}`;
          dirty = true;
        }
      });
      const player = worldCtrl.getPlayer();
      nearestStation = findNearestActivityStation(stations, player.x, player.z, 1.55);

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
        secondaryActors: [...worldCtrl.getNpcsInRoom(), ...companionMgr.toWorldActors()],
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
        cameraOffsetX: cameraX,
      });

      // Station beacon rings
      for (const st of snap.stations) {
        const p = roomMeterToSideScreen(st.x, st.z, snap.bounds, cw, ch, cameraX);
        ctx.save();
        ctx.strokeStyle = nearestStation?.id === st.id ? '#38bdf8' : 'rgba(255,255,255,0.45)';
        ctx.lineWidth = nearestStation?.id === st.id ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.ellipse(p.sx, p.sy, 22 * p.depthScale, 7 * p.depthScale, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Depth-sorted real Phase B/C 2D rigged actors
      const illustration = illustrationForFlatStyle('auto', art.render);
      const nextHits: WorldActorHit2D[] = [];
      const pendingLabels: { actor: WorldStageActor; x: number; y: number; selected: boolean }[] = [];
      for (const actor of snap.actors) {
        const pos = roomMeterToSideScreen(actor.x, actor.z, snap.bounds, cw, ch, cameraX);
        const figureH = Math.min(ch * 0.56, Math.max(96, ch * 0.48)) * pos.depthScale;
        const yawDeg = actor.locomotion === 'idle' && Math.abs(Math.sin(actor.yawRad)) < 0.2 ? 12 : actor.facing > 0 ? 74 : -74;
        const frame = evaluateRig2DFrame({
          actorId: actor.id,
          pose: actor.pose,
          palette: actor.palette,
          stageWidth: cw,
          stageHeight: ch,
          centerX: pos.sx,
          groundY: pos.sy,
          figureHeightPx: figureH,
          yawDeg,
          representationMode: activeRenderStyle.bodyShape.chibiMode ? 'chibi' : 'anime',
          showVitalsFx: true,
          elapsedSeconds: animElapsed,
          animationState: { bodyLoop: actor.bodyLoop },
        });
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
            animationState: { bodyLoop: actor.bodyLoop },
          },
          art,
          1,
        );
        const headY = frame.joints.head?.y ?? pos.sy - figureH * 0.85;
        const tagY = Math.max(46, headY - (frame.headRadiusPx || 18) - 14);
        pendingLabels.push({ actor, x: pos.sx, y: tagY, selected: actor.id === selectedNpcId });
        nextHits.push({
          id: actor.id,
          kind: actor.kind,
          x: pos.sx,
          y: pos.sy - figureH * 0.46,
          radiusX: Math.max(24, figureH * 0.24),
          radiusY: Math.max(40, figureH * 0.52),
        });
      }
      actorHits = nextHits;

      applyWorldStyleFinish2D(canvasEl, snap.renderStyle.surface.overlayPass, cw, ch, activeRenderStyle.bodyShape.chibiMode ? 'chibi' : 'auto');
      // Draw crisp actor nameplates AFTER pixel/style pass so labels stay legible in pixel-art modes.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const lbl of pendingLabels) {
        drawActorLabel(ctx, lbl.actor, lbl.x, lbl.y, lbl.selected);
      }
      lastDrawMs = nowMs;
      lastDrawCostMs = performance.now() - drawT0;
    };
    rafId = requestAnimationFrame(loop);
  });

  onDestroy(() => {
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
  <canvas bind:this={canvasEl} class="side-canvas" onclick={handleCanvasClick}></canvas>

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
      <select class="hud-select" aria-label="Motion cadence" bind:value={cadenceOverride}>
        {#each MOTION_CADENCE_OPTIONS as opt (opt.id)}
          <option value={opt.id}>{opt.shortLabel}</option>
        {/each}
      </select>
      {#if adultAllowed}
        <select class="hud-select" aria-label="Presentation" bind:value={activeWear}>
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
    background: #38bdf8;
    color: #0f172a;
    border-color: #38bdf8;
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
    background: rgba(15, 23, 42, 0.9);
    color: #f8fafc;
    border: 1px solid #38bdf8;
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
    background: rgba(15, 23, 42, 0.86);
    color: #bae6fd;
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
    background: rgba(56, 189, 248, 0.85);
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
      left: 5.2rem;
      right: 0.5rem;
      transform: none;
      justify-content: space-between;
    }
  }
</style>
