<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { gradeHex, isAdultHooksAllowed, roomsOfPlace } from '@lifesim/bundled';
  import { ADULT_AGE } from '@lifesim/engine';
  import { currentArtStyle } from '../../lib/art-style.svelte';
  import {
    createMotionCadenceStepper,
    MOTION_CADENCE_OPTIONS,
    resolveEffectiveCadencePolicy,
    type CadenceOverride,
  } from '../../lib/presentation/motion-cadence';
  import { resolveBodyPlanDescriptor } from '../../lib/rig3d/body-plan';
  import { resolveRenderStyleFromRender } from '../../lib/rig3d/render-styles';
  import { computeWalkMoveVector } from '../../lib/rig3d/world-camera';
  import { typingIn } from '../../lib/keys';
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import { buildRoomActivityStations, findNearestActivityStation, type ActivityStation } from '../../lib/world/activity-stations';
  import { WorldController } from '../../lib/world/world-controller';
  import ModHudOverlay from '../ModHudOverlay.svelte';
  import { applyWorldStyleFinish2D } from './world-backdrop-2d';
  import { dispatchWorldStation } from './world-station-dispatch';
  import {
    hitTestWorldActor2D,
    projectWorldStageSnapshot,
    readSavedDressState,
    roomMeterToTopDown,
    safeWorldDressState,
    setSavedDressState,
    topDownToRoomMeter,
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
  let selectedNpcId = $state<string | null>(null);
  let statusNotice = $state<string | null>(null);
  let lastTarget = $state<{ x: number; z: number } | null>(null);
  let joystickActive = $state(false);
  let joystickVec = $state({ x: 0, y: 0 });
  let joyOrigin = { x: 0, y: 0 };

  const keysHeld = { forward: false, backward: false, left: false, right: false, sprint: false };
  let worldCtrl: WorldController | null = null;
  let boundGame: typeof session.game = null;
  let builtZoneId = '';
  let stations: ActivityStation[] = [];
  let actorHits: WorldActorHit2D[] = [];
  let portalHits: { id: string; kind: 'travel' | 'door' | 'exit'; targetRoomId?: string; x: number; y: number; r: number }[] = [];
  let rafId = 0;
  let dirty = true;
  let lastSig = '';
  const PAD = 34;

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

  function handleCanvasClick(e: MouseEvent) {
    if (!canvasEl || !worldCtrl) return;
    const rect = canvasEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    // 1. Check NPC hit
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

    // 2. Check doorway portal hit
    for (const p of portalHits) {
      if (Math.hypot(px - p.x, py - p.y) <= p.r) {
        if (p.kind === 'door' && p.targetRoomId) {
          session.mutate(() => worldCtrl?.enterRoomById(p.targetRoomId!));
          statusNotice = 'Moved through doorway';
          dirty = true;
          return;
        }
        if (p.kind === 'exit' || p.kind === 'travel') {
          ui.open('act', null, { path: ['Go'] });
          return;
        }
      }
    }

    // 3. Walk to floor position
    const zone = worldCtrl.getZone();
    const m = topDownToRoomMeter(px, py, zone.bounds, PAD, rect.width, rect.height);
    lastTarget = m;
    worldCtrl.setWalkTarget(m.x, m.z);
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

  function drawTopDownToken(
    ctx: CanvasRenderingContext2D,
    actor: WorldStageActor,
    px: number,
    py: number,
    scale: number,
    elapsed: number,
    selected: boolean,
  ) {
    const plan = resolveBodyPlanDescriptor(actor.palette);
    const radius = Math.max(13, Math.min(24, scale * 0.28));
    const bob = actor.locomotion === 'idle' ? Math.sin(elapsed * 2.2) * 0.6 : Math.sin(elapsed * 10) * 1.8;
    const topCol = gradeHex(actor.palette.top, art.render);
    const hairCol = gradeHex(actor.palette.hair, art.render);
    const skinCol = gradeHex(actor.palette.skin, art.render);
    const accentCol = gradeHex(actor.palette.speciesPigment?.accent ?? actor.palette.hair, art.render);

    ctx.save();
    ctx.translate(px, py + bob);

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, radius * 0.45, radius * 0.95, radius * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection / player ring
    if (actor.isPlayer || selected) {
      ctx.strokeStyle = actor.isPlayer ? '#f59e0b' : '#fde68a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rotate directional body features
    ctx.save();
    ctx.rotate(-actor.yawRad + Math.PI / 2);

    // Species wings (top-down silhouette)
    if (plan.wingPairs > 0) {
      ctx.fillStyle = accentCol;
      ctx.globalAlpha = 0.85;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(-radius * 0.2, s * radius * 0.95, radius * 0.65, radius * 0.32, s * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Species tail
    if (plan.tailChain && plan.tailChain !== 'none') {
      const wag = Math.sin(elapsed * (actor.locomotion === 'idle' ? 3 : 8)) * 0.25;
      ctx.strokeStyle = accentCol;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-radius * 0.7, 0);
      ctx.quadraticCurveTo(-radius * 1.2, Math.sin(wag) * radius * 0.6, -radius * 1.45, Math.sin(wag * 1.4) * radius * 0.9);
      ctx.stroke();
    }

    // Shoulders / torso oval
    ctx.fillStyle = actor.palette.dressState === 'uncensored' ? skinCol : topCol;
    ctx.strokeStyle = art.render.lineColor || '#1e1b26';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 0.72, radius * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Forward snout / beak indicator
    if (plan.headMorph !== 'human') {
      ctx.fillStyle = plan.headMorph === 'beak-avian' ? '#d4a644' : skinCol;
      ctx.beginPath();
      if (plan.headMorph === 'beak-avian') {
        ctx.moveTo(radius * 0.45, -4);
        ctx.lineTo(radius * 1.05, 0);
        ctx.lineTo(radius * 0.45, 4);
      } else {
        ctx.ellipse(radius * 0.7, 0, radius * 0.34, radius * 0.26, 0, 0, Math.PI * 2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Head crown
    ctx.fillStyle = hairCol;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Species ears
    if (plan.headMorph !== 'human' && plan.headMorph !== 'beak-avian') {
      ctx.fillStyle = accentCol;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(-radius * 0.08, s * radius * 0.54, radius * 0.2, radius * 0.14, s * 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Crisp facing arrow dot
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(radius * 0.46, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function drawTopDownActorLabel(ctx: CanvasRenderingContext2D, actor: WorldStageActor, px: number, py: number, scale: number, selected: boolean) {
    const radius = Math.max(13, Math.min(24, scale * 0.28));
    const lbl = actor.shortName.slice(0, 16);
    ctx.save();
    ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
    const tw = Math.max(32, ctx.measureText(lbl).width + 10);
    ctx.fillStyle = actor.isPlayer ? 'rgba(245, 158, 11, 0.94)' : selected ? 'rgba(251, 191, 36, 0.96)' : 'rgba(20, 22, 29, 0.86)';
    ctx.beginPath();
    ctx.roundRect?.(px - tw / 2, py - radius - 20, tw, 15, 7);
    ctx.fill();
    ctx.fillStyle = actor.isPlayer || selected ? '#14161d' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, px, py - radius - 12);
    ctx.restore();
  }

  onMount(() => {
    if (!canvasEl || !session.game) return;
    boundGame = session.game;
    worldCtrl = new WorldController(session.game, activeWear);

    let lastMs = performance.now();
    let elapsed = 0;
    let animElapsed = 0;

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
        lastTarget = null;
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
      if (lastTarget && Math.hypot(player.x - lastTarget.x, player.z - lastTarget.z) < 0.25) {
        lastTarget = null;
      }
      nearestStation = findNearestActivityStation(stations, player.x, player.z, 1.55);

      const cw = Math.max(240, canvasEl.clientWidth);
      const ch = Math.max(220, canvasEl.clientHeight);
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
        selectedNpcId ?? '',
        session.version,
      ].join('|');
      if (!dirty && !resized && !cad.advanced && !stepRes.moved && sig === lastSig) return;
      dirty = false;
      lastSig = sig;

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
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, cw, ch);

      const tl = roomMeterToTopDown(snap.bounds.minX, snap.bounds.minZ, snap.bounds, PAD, cw, ch);
      const br = roomMeterToTopDown(snap.bounds.maxX, snap.bounds.maxZ, snap.bounds, PAD, cw, ch);
      const rw = br.px - tl.px;
      const rh = br.py - tl.py;

      // Room floorplan & tile grid
      ctx.fillStyle = snap.roomTheme.floorHex;
      ctx.fillRect(tl.px, tl.py, rw, rh);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.lineWidth = 1;
      const step = Math.max(18, tl.scale * 0.6);
      for (let x = tl.px + step; x < br.px; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, tl.py);
        ctx.lineTo(x, br.py);
        ctx.stroke();
      }
      for (let y = tl.py + step; y < br.py; y += step) {
        ctx.beginPath();
        ctx.moveTo(tl.px, y);
        ctx.lineTo(br.px, y);
        ctx.stroke();
      }

      // Rug
      if (snap.roomTheme.rugHex) {
        ctx.fillStyle = snap.roomTheme.rugHex;
        ctx.globalAlpha = 0.45;
        ctx.fillRect(tl.px + rw * 0.22, tl.py + rh * 0.26, rw * 0.56, rh * 0.48);
        ctx.globalAlpha = 1;
      }

      // Walls border
      ctx.strokeStyle = snap.roomTheme.trimHex;
      ctx.lineWidth = 6;
      ctx.strokeRect(tl.px, tl.py, rw, rh);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tl.px - 3, tl.py - 3, rw + 6, rh + 6);

      // Ambient time-of-day wash
      ctx.fillStyle = `rgba(15, 23, 42, ${(1 - snap.daylight01) * 0.25})`;
      ctx.fillRect(tl.px, tl.py, rw, rh);

      // Furniture & station footprints (text labels drawn AFTER pixel/style pass)
      const pendingFurnLabels: { text: string; x: number; y: number; maxW: number }[] = [];
      for (const lm of snap.landmarks) {
        const p = roomMeterToTopDown(lm.x, lm.z, snap.bounds, PAD, cw, ch);
        const fw = Math.max(16, lm.w * p.scale);
        const fd = Math.max(14, lm.d * p.scale);
        ctx.save();
        ctx.fillStyle = lm.colorHex;
        ctx.globalAlpha = lm.stationId ? 0.82 : 0.9;
        ctx.fillRect(p.px - fw / 2, p.py - fd / 2, fw, fd);
        ctx.strokeStyle = lm.stationId && nearestStation?.id === lm.stationId ? '#f59e0b' : 'rgba(20, 22, 29, 0.5)';
        ctx.lineWidth = lm.stationId && nearestStation?.id === lm.stationId ? 2.5 : 1.2;
        ctx.strokeRect(p.px - fw / 2, p.py - fd / 2, fw, fd);
        ctx.restore();
        const shortLbl = lm.label
          .replace(/\s*\(.*?\)\s*/g, '')
          .replace(/\s*&\s*.*$/, '')
          .replace(/\s+Seat$/, '')
          .replace(/^Solo\s+/i, '');
        pendingFurnLabels.push({ text: shortLbl.length > 0 ? shortLbl : lm.label, x: p.px, y: p.py, maxW: Math.max(18, fw - 6) });
      }

      // Clickable doorway portals (text labels drawn AFTER pixel/style pass)
      const nextPortals: typeof portalHits = [];
      const pendingPortalLabels: { text: string; x: number; y: number }[] = [];
      for (const portal of snap.portals) {
        const p = roomMeterToTopDown(portal.x, portal.z, snap.bounds, PAD, cw, ch);
        const col = portal.kind === 'exit' ? '#f59e0b' : '#d97706';
        ctx.save();
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.88;
        ctx.beginPath();
        ctx.arc(p.px, p.py, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
        pendingPortalLabels.push({ text: portal.kind === 'exit' ? 'OUT' : 'DOOR', x: p.px, y: p.py });
        nextPortals.push({ id: portal.id, kind: portal.kind, targetRoomId: portal.targetRoomId, x: p.px, y: p.py, r: 18 });
      }
      portalHits = nextPortals;

      // Walk target line
      if (lastTarget) {
        const sp = roomMeterToTopDown(player.x, player.z, snap.bounds, PAD, cw, ch);
        const tp = roomMeterToTopDown(lastTarget.x, lastTarget.z, snap.bounds, PAD, cw, ch);
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sp.px, sp.py);
        ctx.lineTo(tp.px, tp.py);
        ctx.stroke();
        ctx.restore();
      }

      // Actors (nameplates drawn AFTER pixel/style pass)
      const nextHits: WorldActorHit2D[] = [];
      const pendingActorLabels: { actor: WorldStageActor; px: number; py: number; scale: number; selected: boolean }[] = [];
      for (const actor of snap.actors) {
        const p = roomMeterToTopDown(actor.x, actor.z, snap.bounds, PAD, cw, ch);
        drawTopDownToken(ctx, actor, p.px, p.py, p.scale, animElapsed, actor.id === selectedNpcId);
        pendingActorLabels.push({ actor, px: p.px, py: p.py, scale: p.scale, selected: actor.id === selectedNpcId });
        nextHits.push({ id: actor.id, kind: actor.kind, x: p.px, y: p.py, radiusX: 22, radiusY: 22 });
      }
      actorHits = nextHits;

      applyWorldStyleFinish2D(canvasEl, snap.renderStyle.surface.overlayPass, cw, ch, 'auto');

      // Render crisp text labels AFTER pixel/style finish so labels stay readable in pixel-art modes.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 9.5px system-ui, sans-serif';
      for (const fl of pendingFurnLabels) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
        ctx.fillText(fl.text, fl.x, fl.y, fl.maxW);
      }
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.fillStyle = '#0f172a';
      for (const pl of pendingPortalLabels) {
        ctx.fillText(pl.text, pl.x, pl.y);
      }
      ctx.restore();
      for (const al of pendingActorLabels) {
        drawTopDownActorLabel(ctx, al.actor, al.px, al.py, al.scale, al.selected);
      }
    };
    rafId = requestAnimationFrame(loop);
  });

  onDestroy(() => {
    cancelAnimationFrame(rafId);
  });
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} onblur={clearHeldKeys} />

<section
  class="topdown-stage"
  aria-label="Interactive Top-Down World"
  data-testid="world-stage-top-down"
  data-world-mode="top-down"
  data-rig-style={activeRenderStyle.id}
  data-rig-cadence={effectiveCadence}
>
  <canvas bind:this={canvasEl} class="topdown-canvas" onclick={handleCanvasClick}></canvas>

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
    <div class="interact-banner" data-testid="topdown-station-prompt">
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
  .topdown-stage {
    position: relative;
    flex: 1;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: var(--asphalt);
  }
  .topdown-canvas {
    width: 100%;
    height: 100%;
    display: block;
    cursor: crosshair;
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
    background: rgba(15, 23, 42, 0.8);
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
