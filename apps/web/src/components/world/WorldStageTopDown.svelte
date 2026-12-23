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
  import { applyWorldStyleFinish2D } from './world-backdrop-2d';
  import { drawTopDownFurnitureProp, drawTopDownPortal, drawTopDownRoomArt } from './world-topdown-art';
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
  let stationHits: { id: string; label: string; x: number; y: number; w: number; h: number; station: ActivityStation }[] = [];
  let portalHits: { id: string; label: string; kind: 'travel' | 'door' | 'exit'; targetRoomId?: string; x: number; y: number; r: number }[] = [];
  let pendingStationId: string | null = null;
  let pendingPortalId: string | null = null;
  let hoveredStationId = $state<string | null>(null);
  let hoveredPortalId = $state<string | null>(null);
  let hoveredAny = $state(false);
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

  function handlePointerMove(e: PointerEvent) {
    if (!canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const actorHit = hitTestWorldActor2D(px, py, actorHits);
    if (actorHit && actorHit.kind === 'npc') {
      hoveredStationId = null;
      hoveredPortalId = null;
      hoveredAny = true;
      return;
    }
    const stHit = stationHits.find((s) => Math.abs(px - s.x) <= s.w / 2 + 6 && Math.abs(py - s.y) <= s.h / 2 + 6);
    if (stHit) {
      if (hoveredStationId !== stHit.id) dirty = true;
      hoveredStationId = stHit.id;
      hoveredPortalId = null;
      hoveredAny = true;
      return;
    }
    const pHit = portalHits.find((p) => Math.hypot(px - p.x, py - p.y) <= p.r);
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

    // 1. Check NPC hit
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

    // 2. Check station hit (walk to station and use on arrival)
    const stHit = stationHits.find((s) => Math.abs(px - s.x) <= s.w / 2 + 6 && Math.abs(py - s.y) <= s.h / 2 + 6);
    if (stHit) {
      pendingPortalId = null;
      if (Math.hypot(player.x - stHit.station.x, player.z - stHit.station.z) <= stHit.station.radiusM + 0.3) {
        pendingStationId = null;
        useStation(stHit.station);
      } else {
        pendingStationId = stHit.id;
        lastTarget = { x: stHit.station.x, z: stHit.station.z };
        worldCtrl.setWalkTarget(stHit.station.x, stHit.station.z);
      }
      dirty = true;
      return;
    }

    // 3. Check doorway portal hit
    for (const p of portalHits) {
      if (Math.hypot(px - p.x, py - p.y) <= p.r) {
        pendingStationId = null;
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

    // 4. Walk to floor position
    pendingStationId = null;
    pendingPortalId = null;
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

  function drawTopDownActorLabel(ctx: CanvasRenderingContext2D, actor: WorldStageActor, px: number, y: number, selected: boolean) {
    const lbl = actor.shortName.slice(0, 16);
    ctx.save();
    ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
    const tw = Math.max(32, ctx.measureText(lbl).width + 10);
    ctx.fillStyle = actor.isPlayer ? 'rgba(245, 158, 11, 0.94)' : selected ? 'rgba(251, 191, 36, 0.96)' : 'rgba(20, 22, 29, 0.88)';
    ctx.beginPath();
    ctx.roundRect?.(px - tw / 2, y - 9, tw, 17, 8);
    ctx.fill();
    ctx.fillStyle = actor.isPlayer || selected ? '#14161d' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, px, y);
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
      if (pendingStationId) {
        const st = stations.find((s) => s.id === pendingStationId);
        if (!st) pendingStationId = null;
        else if (Math.hypot(player.x - st.x, player.z - st.z) <= st.radiusM + 0.25) {
          pendingStationId = null;
          useStation(st);
        }
      }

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
      ctx.fillStyle = '#161820';
      ctx.fillRect(0, 0, cw, ch);

      const tl = roomMeterToTopDown(snap.bounds.minX, snap.bounds.minZ, snap.bounds, PAD, cw, ch);
      const br = roomMeterToTopDown(snap.bounds.maxX, snap.bounds.maxZ, snap.bounds, PAD, cw, ch);
      const rw = br.px - tl.px;
      const rh = br.py - tl.py;

      drawTopDownRoomArt({
        ctx,
        tl,
        br,
        rw,
        rh,
        scale: tl.scale,
        theme: snap.roomTheme,
        templateKind: snap.templateKind,
        daylight01: snap.daylight01,
      });

      // Ambient time-of-day wash
      ctx.fillStyle = `rgba(16, 18, 26, ${(1 - snap.daylight01) * 0.2})`;
      ctx.fillRect(tl.px, tl.py, rw, rh);

      // Illustrated furniture & interactive station props
      const pendingFurnLabels: { text: string; x: number; y: number; maxW: number; isStation: boolean }[] = [];
      const nextStationHits: typeof stationHits = [];
      for (const lm of snap.landmarks) {
        const p = roomMeterToTopDown(lm.x, lm.z, snap.bounds, PAD, cw, ch);
        const fw = Math.max(22, lm.w * p.scale);
        const fd = Math.max(18, lm.d * p.scale);
        const isActive = !!(lm.stationId && nearestStation?.id === lm.stationId);
        const isHovered = !!(lm.stationId && hoveredStationId === lm.stationId);
        drawTopDownFurnitureProp({ ctx, lm, px: p.px, py: p.py, fw, fd, isActive, isHovered });
        if (lm.stationId) {
          const st = snap.stations.find((s) => s.id === lm.stationId);
          if (st) nextStationHits.push({ id: st.id, label: st.label, x: p.px, y: p.py, w: fw, h: fd, station: st });
        }
        const shortLbl = lm.label
          .replace(/\s*\(.*?\)\s*/g, '')
          .replace(/\s*&\s*.*$/, '')
          .replace(/\s+Seat$/, '')
          .replace(/^Solo\s+/i, '');
        pendingFurnLabels.push({
          text: shortLbl.length > 0 ? shortLbl : lm.label,
          x: p.px,
          y: p.py + fd / 2 + 8,
          maxW: Math.max(36, fw + 20),
          isStation: !!lm.stationId,
        });
      }
      stationHits = nextStationHits;

      // Architectural doorway portals & welcome mats
      const nextPortals: typeof portalHits = [];
      const pendingPortalLabels: { text: string; x: number; y: number }[] = [];
      for (const portal of snap.portals) {
        const p = roomMeterToTopDown(portal.x, portal.z, snap.bounds, PAD, cw, ch);
        drawTopDownPortal({ ctx, portal, px: p.px, py: p.py, isHovered: hoveredPortalId === portal.id });
        const pLbl = portal.kind === 'exit' ? 'Exit' : portal.label.replace(/^To /, '');
        pendingPortalLabels.push({ text: pLbl, x: p.px, y: p.py + (portal.kind === 'exit' ? 19 : -12) });
        nextPortals.push({ id: portal.id, label: pLbl, kind: portal.kind, targetRoomId: portal.targetRoomId, x: p.px, y: p.py, r: 22 });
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

      // Expressive 3/4-top-down Phase B/C animated characters sorted back-to-front
      const illustration = illustrationForFlatStyle('auto', art.render);
      const nextHits: WorldActorHit2D[] = [];
      const pendingActorLabels: { actor: WorldStageActor; px: number; y: number; selected: boolean }[] = [];
      for (const actor of snap.actors) {
        const p = roomMeterToTopDown(actor.x, actor.z, snap.bounds, PAD, cw, ch);
        const figureH = Math.max(48, Math.min(84, p.scale * 0.96));
        const selected = actor.id === selectedNpcId;

        // Ground shadow + player/selection ring
        ctx.save();
        ctx.fillStyle = 'rgba(12, 10, 8, 0.34)';
        ctx.beginPath();
        ctx.ellipse(p.px, p.py + 8, figureH * 0.24, figureH * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        if (actor.isPlayer || selected) {
          ctx.strokeStyle = actor.isPlayer ? '#f59e0b' : '#fde68a';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(p.px, p.py + 8, figureH * 0.29, figureH * 0.13, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();

        const yawDeg = Math.sin(actor.yawRad) * 72;
        const frame = evaluateRig2DFrame({
          actorId: actor.id,
          pose: actor.pose,
          palette: actor.palette,
          stageWidth: cw,
          stageHeight: ch,
          centerX: p.px,
          groundY: p.py + 12,
          figureHeightPx: figureH,
          yawDeg,
          representationMode: 'chibi',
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

        const headY = frame.joints.head?.y ?? p.py - figureH * 0.72;
        const labelY = Math.max(46, headY - (frame.headRadiusPx || 14) - 12);
        pendingActorLabels.push({ actor, px: p.px, y: labelY, selected });
        nextHits.push({
          id: actor.id,
          kind: actor.kind,
          x: p.px,
          y: p.py - figureH * 0.35,
          radiusX: Math.max(18, figureH * 0.3),
          radiusY: Math.max(28, figureH * 0.56),
        });
      }
      actorHits = nextHits;

      applyWorldStyleFinish2D(canvasEl, snap.renderStyle.surface.overlayPass, cw, ch, 'chibi');

      // Render crisp text labels AFTER pixel/style finish so labels stay readable in pixel-art modes.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const fl of pendingFurnLabels) {
        if (!fl.isStation && hoveredStationId !== null) continue;
        ctx.font = fl.isStation ? '700 9.5px system-ui, sans-serif' : '600 8.5px system-ui, sans-serif';
        const tw = Math.min(fl.maxW + 8, ctx.measureText(fl.text).width + 8);
        ctx.fillStyle = fl.isStation ? 'rgba(20, 22, 29, 0.82)' : 'rgba(20, 22, 29, 0.52)';
        ctx.beginPath();
        ctx.roundRect?.(fl.x - tw / 2, fl.y - 6.5, tw, 13, 6);
        ctx.fill();
        ctx.fillStyle = fl.isStation ? '#fde68a' : 'rgba(248, 250, 252, 0.88)';
        ctx.fillText(fl.text, fl.x, fl.y, fl.maxW);
      }
      ctx.font = '700 9px system-ui, sans-serif';
      for (const pl of pendingPortalLabels) {
        const tw = ctx.measureText(pl.text).width + 10;
        ctx.fillStyle = 'rgba(20, 22, 29, 0.86)';
        ctx.beginPath();
        ctx.roundRect?.(pl.x - tw / 2, pl.y - 7, tw, 14, 7);
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        ctx.fillText(pl.text, pl.x, pl.y);
      }
      ctx.restore();
      for (const al of pendingActorLabels) {
        drawTopDownActorLabel(ctx, al.actor, al.px, al.y, al.selected);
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
  <canvas
    bind:this={canvasEl}
    class="topdown-canvas"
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
  .topdown-canvas.pointer {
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
