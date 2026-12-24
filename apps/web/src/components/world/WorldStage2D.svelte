<script lang="ts">
  import { talkPartnerOf } from '../../lib/world/world-talk';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { isAdultHooksAllowed, roomsOfPlace } from '@lifesim/bundled';
  import { ADULT_AGE } from '@lifesim/engine';
  import { currentArtStyle } from '../../lib/art-style.svelte';
  import {
    createMotionCadenceStepper,
    MOTION_CADENCE_OPTIONS,
    resolveEffectiveCadencePolicy,
    type CadenceOverride,
  } from '../../lib/presentation/motion-cadence';
  import { actPanelInsets } from '../../lib/world/act-panel';
  import { actProps } from '../../lib/world/act-props';
  import { actPlaceFor, playerAct } from '../../lib/world/player-act';
  import { jointsFromPose } from '../../lib/world/pose-joints';
  import { evaluateRig2DFrame } from '../../lib/rig2d/rig2d-skeleton';
  import { paintRigActor } from '../../lib/rig2d/rig2d-puppet';
  import { illustrationForFlatStyle } from '../../lib/rig2d/illustration';
  import { resolveRenderStyleFromRender } from '../../lib/rig3d/render-styles';
  import { computeWalkMoveVector } from '../../lib/world/walk-input';
  import { typingIn } from '../../lib/keys';
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import type { ActivityStation } from '../../lib/world/activity-stations';
  import { companyHere, shareWhereabouts } from '../../lib/world/company';
  import { stationBlocked, type Interactable } from '../../lib/world/interactables';
  import { PinchTracker } from '../../lib/world/pinch';
  import { WorldController } from '../../lib/world/world-controller';
  import ModHudOverlay from '../ModHudOverlay.svelte';
  import { applyWorldStyleFinish2D } from './world-backdrop-2d';
  import { buildProp, DEFAULT_PROP_COLORS, turnParts } from '../../lib/world/prop-parts';
  import { WALL_HEIGHT, type PlacedProp } from '../../lib/world/scene-plan';
  import { StreetState } from '../../lib/world/street.svelte';
  import { turnedParts, type LooseThing } from '../../lib/world/street-things';
  import type { WorldPortal } from '../../lib/world/world-interfaces';
  import SpeechBubbles from './SpeechBubbles.svelte';
  import WorldStreetHud from './WorldStreetHud.svelte';
  import {
    paintNight,
    paintOutdoorObject,
    paintParts,
    paintProp,
    RoomShellCache,
    paintStreetGround,
    propScreenBox,
    px as projX,
    py as projY,
    unproject,
    type PaintLook,
    type Projection2D,
  } from './prop-paint-2d';
  import { figureYawDeg, frameScale, framingAt, rideLead, VIEWS_2D, type View2D } from './view-2d';
  import { quarter, turnBody, turnBounds, turnBox, turnChunk, turnPlan, turnPoint, unturnPoint, type QuarterTurn } from '../../lib/world/view-turn';
  import { reducedMotionNow } from '../../lib/display';
  import { dispatchWorldStation } from './world-station-dispatch';
  import {
    hitTestWorldActor2D,
    projectWorldStageSnapshot,
    readSavedDressState,
    safeWorldDressState,
    setSavedDressState,
    type WorldActorHit2D,
    type WorldDressState,
    type WorldStageActor,
  } from './world-stage-state';

  // The drawn 2D world: one camera that tilts from the street to looking down on it, and turns by quarters. The views
  // are where it starts. Everything below `turnBody` and friends is in the turned view's own x and z.
  let {
    view,
    modalOpen = false,
    onInspectNpc,
  }: {
    view: View2D;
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
    const place = g?.world.places[g.player.location];
    return (street.outside && place && g?.world.districts[place.district]?.name) || place?.name || 'World';
  });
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
  let stations: readonly ActivityStation[] = [];
  const street = new StreetState();
  const nearestStation = $derived(street.station);
  interface BoxHit<T> {
    x: number;
    y: number;
    w: number;
    h: number;
    target: T;
  }
  let actorHits: WorldActorHit2D[] = [];
  let stationHits: BoxHit<ActivityStation>[] = [];
  let portalHits: BoxHit<WorldPortal>[] = [];
  let thingHits: BoxHit<LooseThing>[] = [];
  const boxAt = <T,>(hits: BoxHit<T>[], px: number, py: number) =>
    [...hits].reverse().find((h) => px >= h.x - 5 && px <= h.x + h.w + 5 && py >= h.y - 5 && py <= h.y + h.h + 5)?.target ?? null;

  const preset = $derived(VIEWS_2D[view]);
  /** Where the camera is tilted to, and where it has got to. */
  let tilt = $state(untrack(() => VIEWS_2D[view].tilt));
  let tilted = untrack(() => tilt);
  $effect(() => {
    tilt = preset.tilt;
    dirty = true;
  });
  function setTilt(next: number) {
    tilt = Math.max(0, Math.min(1, next));
    dirty = true;
  }

  let turn = $state<QuarterTurn>(0);
  /** The picture from before a turn, sliding away over the new one. */
  let swing: { from: HTMLCanvasElement; way: number; since: number } | null = null;
  function setTurn(next: number) {
    const to = quarter(next);
    if (to === turn) return;
    if (canvasEl && !reducedMotionNow()) {
      const from = document.createElement('canvas');
      from.width = canvasEl.width;
      from.height = canvasEl.height;
      from.getContext('2d')?.drawImage(canvasEl, 0, 0);
      swing = { from, way: quarter(to - turn) === 3 ? 1 : -1, since: performance.now() };
    }
    turn = to;
    camera = null;
    pan = null;
    dirty = true;
  }

  /** Looking around: how far the view was dragged from the player, in the view's own metres. */
  let pan: { x: number; z: number } | null = null;
  let drag: { id: number; x: number; y: number; far: boolean } | null = null;
  /** The click that ends a drag isn't a step. */
  let dragged = false;
  function startDrag(e: PointerEvent) {
    dragged = false;
    drag = e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY, far: false } : null;
  }
  function moveDrag(e: PointerEvent): boolean {
    if (!drag || drag.id !== e.pointerId || fingers.pinched) return false;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.far && Math.hypot(dx, dy) < 8) return false;
    drag = { ...drag, x: e.clientX, y: e.clientY, far: true };
    dragged = true;
    const cap = (v: number) => Math.max(-14, Math.min(14, v));
    pan = { x: cap((pan?.x ?? 0) - dx / proj.s), z: cap((pan?.z ?? 0) - dy / (proj.s * proj.kz)) };
    dirty = true;
    return true;
  }
  function resetCamera() {
    setTurn(0);
    setTilt(preset.tilt);
    setZoom(1);
    pan = null;
  }
  const ZOOM_MIN = 0.45;
  const ZOOM_MAX = 2.6;
  const zoomKey = $derived(`lifesim.world.zoom.${view}`);
  let zoom = $state(1);
  $effect(() => {
    try {
      const saved = Number(localStorage.getItem(zoomKey));
      zoom = saved >= ZOOM_MIN && saved <= ZOOM_MAX ? saved : 1;
    } catch {
      zoom = 1;
    }
  });
  function setZoom(next: number) {
    zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
    dirty = true;
    try {
      localStorage.setItem(zoomKey, zoom.toFixed(2));
    } catch {
      // Private browsing: the zoom lasts for this visit.
    }
  }
  // Two fingers zoom on touch screens.
  const fingers = new PinchTracker();
  function pinch(e: PointerEvent): boolean {
    const ratio = fingers.move(e);
    if (ratio === null) return false;
    setZoom(zoom * ratio);
    return true;
  }

  let proj: Projection2D = { s: 100, ox: 0, oy: 0, kz: 1, ky: 0.55 };
  let camera: { x: number; z: number } | null = null;
  let pendingStationId: string | null = null;
  let pendingPortalId: string | null = null;
  let hoveredStationId = $state<string | null>(null);
  let hoveredPortalId = $state<string | null>(null);
  let hoveredAny = $state(false);
  let rafId = 0;
  let dirty = true;
  let lastSig = '';

  $effect(() => {
    void art.id;
    void activeRenderStyle.id;
    void effectiveCadence;
    void activeWear;
    camera = null;
    dirty = true;
    lastSig = '';
  });

  const roomsInPlace = $derived.by(() => {
    session.version;
    const g = session.game;
    const place = g ? g.world.places[g.player.location] : undefined;
    return place ? roomsOfPlace(place) : [];
  });

  function tryStation(st: ActivityStation) {
    const blocked = session.game ? stationBlocked(session.game, st) : null;
    if (blocked) statusNotice = blocked;
    else useStation(st);
  }

  function useStation(st: ActivityStation) {
    dispatchWorldStation(worldCtrl, st, {
      onNotice: (msg) => {
        statusNotice = msg;
      },
    });
  }

  /** The same for the prompts, the E key and clicking. */
  function use(thing: Interactable) {
    if (street.use(thing)) dirty = true;
    else if (thing.blocked) statusNotice = thing.blocked;
    else if (thing.station) useStation(thing.station);
    else if (thing.target) inspect(thing.target);
  }

  function inspect(npcId: string) {
    selectedNpcId = npcId;
    street.greet(npcId);
    if (onInspectNpc) onInspectNpc(npcId);
    else ui.open('person', null, { id: npcId });
    dirty = true;
  }

  $effect(() => {
    if (!street.notice) return;
    statusNotice = street.notice;
    street.notice = null;
  });

  function handlePointerMove(e: PointerEvent) {
    if (!canvasEl || pinch(e) || moveDrag(e)) return;
    const rect = canvasEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const overNpc = hitTestWorldActor2D(px, py, actorHits)?.kind === 'npc';
    const st = overNpc ? null : boxAt(stationHits, px, py);
    const portal = overNpc || st ? null : boxAt(portalHits, px, py);
    const thing = overNpc || st || portal ? null : boxAt(thingHits, px, py);
    if (hoveredStationId !== (st?.id ?? null) || hoveredPortalId !== (portal?.id ?? null)) dirty = true;
    hoveredStationId = st?.id ?? null;
    hoveredPortalId = portal?.id ?? null;
    hoveredAny = overNpc || !!st || !!portal || !!thing;
  }

  function walkTo(x: number, z: number) {
    lastTarget = { x, z };
    pan = null;
    worldCtrl?.setWalkTarget(x, z);
    dirty = true;
  }

  function handleCanvasClick(e: MouseEvent) {
    if (!canvasEl || !worldCtrl || fingers.pinched || dragged) return;
    const rect = canvasEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const player = worldCtrl.getPlayer();
    pendingStationId = null;
    pendingPortalId = null;
    street.forget();

    const hit = hitTestWorldActor2D(px, py, actorHits);
    if (hit && hit.kind === 'npc') {
      const npc = worldCtrl.getNpcsInRoom().find((n) => n.id === hit.id);
      if (npc) worldCtrl.setWalkTarget(npc.x, npc.z);
      inspect(hit.id);
      return;
    }
    const st = boxAt(stationHits, px, py);
    if (st) {
      if (Math.hypot(player.x - st.x, player.z - st.z) <= st.radiusM + 0.3) tryStation(st);
      else {
        pendingStationId = st.id;
        walkTo(st.x, st.z);
      }
      return;
    }
    const portal = boxAt(portalHits, px, py);
    if (portal) {
      if (Math.hypot(player.x - portal.x, player.z - portal.z) <= portal.radiusM + 0.5) usePortal(portal);
      else {
        pendingPortalId = portal.id;
        walkTo(portal.x, portal.z);
      }
      return;
    }
    const thing = boxAt(thingHits, px, py);
    if (thing) {
      const id = `${thing.kind}:${thing.id}`;
      const near = street.reach.find((i) => i.id === id);
      if (near) use(near);
      else {
        street.whenReached(id, use);
        walkTo(thing.x, thing.z);
      }
      return;
    }
    const at = unproject(proj, px, py);
    const m = unturnPoint(at.x, at.z, turn);
    const { bounds } = worldCtrl.getZone();
    walkTo(Math.max(bounds.minX, Math.min(bounds.maxX, m.x)), Math.max(bounds.minZ, Math.min(bounds.maxZ, m.z)));
  }

  function usePortal(portal: WorldPortal) {
    if (portal.kind === 'travel') void street.enter(portal.targetPlaceId);
    else street.usePortal(portal);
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
    if (!modalOpen && !talkingWith) return;
    clearHeldKeys();
    // Menus offer what can be done from this spot.
    street.record();
  });

  $effect(() => {
    if (!statusNotice) return;
    const t = setTimeout(() => {
      statusNotice = null;
    }, 4000);
    return () => clearTimeout(t);
  });

  let bubbles = $state<ReturnType<typeof SpeechBubbles> | null>(null);
  let heads = new Map<string, { x: number; y: number }>();
  const talkingWith = $derived.by(() => {
    session.version;
    return talkPartnerOf(session.game);
  });

  function onKeyDown(e: KeyboardEvent) {
    if (
      modalOpen ||
      talkingWith ||
      e.defaultPrevented ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      typingIn(e.target) ||
      document.querySelector('dialog:modal')
    )
      return;
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') keysHeld.forward = true;
    else if (k === 's' || e.key === 'ArrowDown') keysHeld.backward = true;
    else if (k === 'a' || e.key === 'ArrowLeft') keysHeld.left = true;
    else if (k === 'd' || e.key === 'ArrowRight') keysHeld.right = true;
    else if (e.key === 'Shift') keysHeld.sprint = true;
    else if (k === 'e' && street.reach.length) {
      e.preventDefault();
      use(street.reach[0]!);
    } else if (k === 'q') setTurn(turn - 1);
    else if (k === 'r') setTurn(turn + 1);
    else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      setTilt(tilt + (e.key === 'PageUp' ? 0.25 : -0.25));
    } else if (e.key === '0') resetCamera();
    else if (e.key === '+' || e.key === '=') setZoom(zoom * 1.15);
    else if (e.key === '-') setZoom(zoom / 1.15);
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

  function drawActorLabel(ctx: CanvasRenderingContext2D, actor: WorldStageActor, px: number, y: number, selected: boolean) {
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

  const shell = new RoomShellCache();

  onMount(() => {
    if (!canvasEl || !session.game) return;
    boundGame = session.game;
    worldCtrl = new WorldController(session.game, activeWear);

    let lastMs = performance.now();
    let elapsed = 0;
    let animElapsed = 0;
    let lastDrawMs = 0;
    let lastCostMs = 0;
    let cameraMoving = false;
    /** 0 to 1: how far the view has moved in on something hands-on. */
    let closeUp = 0;
    /** How far they have walked into or out of the picture, until told they can turn it. */
    let into = 0;
    let toldAboutTurning = false;
    let wasAt = { x: 0, z: 0 };

    const loop = (nowMs: number) => {
      rafId = requestAnimationFrame(loop);
      if (document.hidden || (modalOpen && !ui.stageInWorld) || !canvasEl || !session.game) {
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
        camera = null;
        pan = null;
        // Rooms are laid out to be seen from the front.
        if (zone.kind !== 'exterior') turn = 0;
        dirty = true;
      }

      stations = zone.stations;
      worldCtrl.setAct(playerAct.now ? actPlaceFor(playerAct.now.prop) : null);
      worldCtrl.setTalk(talkingWith);

      const walk = computeWalkMoveVector(keysHeld, joystickVec, (-turn * Math.PI) / 2);
      const stepRes = worldCtrl.step(rawDt, { moveX: walk.moveX, moveZ: walk.moveZ, sprint: walk.sprint });
      if (stepRes.portalTriggered) usePortal(stepRes.portalTriggered);
      street.update(worldCtrl);
      shareWhereabouts(worldCtrl);
      const others = [...worldCtrl.getNpcsInRoom(), ...companyHere(worldCtrl)].map((o) => turnBody(o, turn));
      const player = worldCtrl.getPlayer();
      if (lastTarget && Math.hypot(player.x - lastTarget.x, player.z - lastTarget.z) < 0.25) {
        lastTarget = null;
      }
      if (pendingStationId) {
        const st = stations.find((s) => s.id === pendingStationId);
        if (!st) pendingStationId = null;
        else if (Math.hypot(player.x - st.x, player.z - st.z) <= st.radiusM + 0.25) {
          pendingStationId = null;
          tryStation(st);
        }
      }
      if (pendingPortalId && !stepRes.portalTriggered) {
        const p = zone.portals.find((q) => q.id === pendingPortalId);
        if (!p) pendingPortalId = null;
        else if (Math.hypot(player.x - p.x, player.z - p.z) <= p.radiusM + 0.3) {
          pendingPortalId = null;
          usePortal(p);
        }
      }

      const perch = worldCtrl.getActPerch();
      const act = perch ? playerAct.now : null;
      const partner = act ? null : worldCtrl.getTalkPartner();
      const near = act || partner ? 1 : 0;
      closeUp += (near - closeUp) * (1 - Math.exp(-rawDt * 5));
      if (Math.abs(closeUp - near) > 0.004) dirty = true;
      else closeUp = near;
      if (Math.abs(tilted - tilt) > 0.002) {
        tilted += (tilt - tilted) * (reducedMotionNow() ? 1 : 1 - Math.exp(-rawDt * 8));
        dirty = true;
      } else tilted = tilt;
      if (swing) dirty = true;
      if (stepRes.moved || partner || act) pan = null;
      // Seen side-on, a street that runs into the picture is better turned round.
      if (!toldAboutTurning && zone.kind === 'exterior' && tilted < 0.3 && !worldCtrl.getRide()) {
        const step = turnPoint(player.x - wasAt.x, player.z - wasAt.z, turn);
        if (stepRes.moved) into = Math.abs(step.z) > Math.abs(step.x) * 2 ? into + Math.abs(step.z) : 0;
        if (into > 7) {
          toldAboutTurning = true;
          statusNotice = ui.narrow ? 'Turn the view with ⟲ ⟳ to follow this street.' : 'Q and R turn the view, to follow this street.';
        }
      }
      wasAt = { x: player.x, z: player.z };
      // The player and their surroundings, as the view sees them.
      const me = turnBody(player, turn);
      const other = partner && turnBody(partner, turn);
      const b = turnBounds(zone.bounds, turn);
      const seen = turn === 0 ? zone : { ...zone, bounds: b, space: { ...zone.space, width: b.maxX - b.minX, depth: b.maxZ - b.minZ } };
      const cfg = framingAt(tilted);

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
        zoom.toFixed(2),
        hoveredStationId ?? '',
        hoveredPortalId ?? '',
        nearestStation?.id ?? '',
        selectedNpcId ?? '',
        others.map((o) => `${o.id}${o.x.toFixed(2)}${o.z.toFixed(2)}${o.yawRad.toFixed(1)}`).join(),
        session.version,
      ].join('|');
      // Standing still only needs a breath now and then; give slow computers a rest between those.
      const gliding = !!camera && Math.hypot(camera.x - me.x, camera.z - me.z) > 0.02 && cameraMoving;
      if (
        !dirty &&
        !resized &&
        !stepRes.moved &&
        !gliding &&
        sig === lastSig &&
        (!cad.advanced || nowMs - lastDrawMs < Math.max(60, lastCostMs * 2.5))
      )
        return;
      const drawT0 = performance.now();
      dirty = false;
      lastSig = sig;

      const snap = projectWorldStageSnapshot({
        game: session.game,
        zone: seen,
        playerActor: me,
        secondaryActors: others,
        stations,
        artStyle: art,
        wearMode: activeWear,
        adultAllowed,
        selectedNpcId,
        cadenceOverride,
        playerPose: act?.pose,
        elapsedSeconds: animElapsed,
      });

      const ctx = canvasEl.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Camera: follow the player, but don't show more emptiness beyond a room than needed.
      const outside = zone.kind === 'exterior';
      const { ky, kz } = cfg;
      const rode = worldCtrl.getRide()?.state;
      const riding = rode && turnBody(rode, turn);
      let s = outside ? frameScale(cw, ch, cfg.streetM, cfg.streetWideM, zoom, riding?.speed) : frameScale(cw, ch, cfg.roomM, cfg.roomWideM, zoom);
      // Step back a little if that brings the far wall, and whoever works there, into view.
      if (!outside) s = Math.max(s * 0.88, Math.min(s, (ch - 60) / (seen.space.depth * kz + WALL_HEIGHT * ky)));
      // Keep clear of the controls.
      const covered = actPanelInsets(cw, ch, ui.narrow, !!partner);
      const vh = ch - closeUp * covered.bottom;
      let nearer = 1.45;
      // Room for both heads, and what they say above them.
      if (other) nearer = Math.min(nearer, Math.max(0.5, (vh * 0.86 - 92) / ((1.8 * ky + Math.abs(other.z - me.z) * kz) * s)));
      s *= 1 + closeUp * (nearer - 1);
      const vw = cw - closeUp * covered.right;
      const lead = riding ? rideLead(riding, cw / s, ch / (s * kz)) : { x: 0, z: 0 };
      // Between the two of you while you talk.
      const want = other
        ? { x: (me.x + other.x) / 2, z: (me.z + other.z) / 2 }
        : { x: me.x + lead.x + (pan?.x ?? 0), z: me.z + lead.z + (pan?.z ?? 0) };
      if (!camera) camera = want;
      const ease = drag?.far ? 1 : 1 - Math.exp(-rawDt * 9);
      const before = camera;
      camera = { x: camera.x + (want.x - camera.x) * ease, z: camera.z + (want.z - camera.z) * ease };
      cameraMoving = Math.hypot(camera.x - before.x, camera.z - before.z) * s > 0.2;
      /** Offset that keeps `lo..hi` on screen: centred when it fits, following `focus` when it doesn't. */
      const frame1 = (lo: number, hi: number, focus: number, size: number, at: number) => {
        if (hi - lo <= size) return (size - (hi + lo)) / 2;
        return Math.max(size - hi, Math.min(-lo, size * at - focus));
      };
      const flare = 0.34 * (b.maxZ - b.minZ) * ky;
      const margin = 26;
      proj = outside
        ? { s, kz, ky, ox: vw / 2 - camera.x * s, oy: vh * cfg.streetAt - camera.z * s * kz }
        : {
            s,
            kz,
            ky,
            ox: frame1((b.minX - flare) * s - margin, (b.maxX + flare) * s + margin, camera.x * s, vw, 0.5),
            oy: frame1(b.minZ * s * kz - WALL_HEIGHT * s * ky - margin, b.maxZ * s * kz + margin, camera.z * s * kz, vh, 0.8 + closeUp * 0.08),
          };

      const chibi = preset.chibi || !!activeRenderStyle.bodyShape.chibiMode;
      const figureH = (chibi ? 1.4 : cfg.figureM) * s;
      const lit = snap.daylight01;
      const look: PaintLook = { ink: activeRenderStyle.lineArt.lineArtAmount > 0.1 ? activeRenderStyle.lineArt.inkColor : null, daylight: lit };
      const open = worldCtrl.getOpenWorld();
      const reach = Math.max(cw, ch / Math.min(1, kz)) / s / 2 + 14;
      const lamps: { x: number; y: number; r: number }[] = [];
      /** Everything standing on the floor, far to near, with characters in between. */
      const layers: { z: number; draw: () => void }[] = [];
      const nextStationHits: typeof stationHits = [];
      const nextPortalHits: typeof portalHits = [];
      const cover = { x: me.x, z: me.z };

      if (outside) {
        const focus = unturnPoint(camera.x, camera.z, turn);
        const chunks = open.near(focus.x, focus.z, reach).map((c) => turnChunk(c, turn));
        const objects = paintStreetGround(ctx, chunks, camera, proj, look, snap.sky, cw, ch);
        for (const o of objects) {
          layers.push({ z: o.z + o.d / 2, draw: () => paintOutdoorObject(ctx, o, proj, look, cover) });
          if (o.kind === 'street-lamp') lamps.push({ x: projX(proj, o.x), y: projY(proj, o.h * 0.9, o.z), r: 3.2 * s });
        }
        for (const st of stations) {
          const p = turnPoint(st.x, st.z, turn);
          nextStationHits.push({ x: projX(proj, p.x) - s * 0.8, y: projY(proj, 0.9, p.z), w: s * 1.6, h: s * 0.9, target: st });
        }
      } else if (zone.plan) {
        const plan = turnPlan(zone.plan, turn);
        ctx.fillStyle = '#1b1a24';
        ctx.fillRect(0, 0, cw, ch);
        shell.paint(ctx, plan, b, proj, look, snap.sky, dpr);
        const drawProp = (p: PlacedProp) => {
          const lead = !act && p.stationId && (p.stationId === hoveredStationId || p.stationId === nearestStation?.id);
          if (lead) {
            ctx.strokeStyle = '#f7b955';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(projX(proj, p.x), projY(proj, 0, p.z), (p.w / 2 + 0.16) * s, (p.d / 2 + 0.16) * s * kz, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          const box = propScreenBox(p, proj);
          const near = Math.abs(p.x - me.x) < p.w / 2 + 0.2;
          const over =
            p.y === 0
              ? p.z > me.z && p.h > 0.9 && near && box.y < projY(proj, 0.5, me.z)
              : near && box.y < projY(proj, 0, me.z) && box.y + box.h > projY(proj, 0, me.z) - figureH;
          ctx.save();
          if (over) ctx.globalAlpha = p.y === 0 ? 0.45 : 0.18;
          paintProp(ctx, p, proj, look);
          ctx.restore();
        };
        for (const p of plan.props) {
          if (p.kind === 'floor-lamp' || p.kind === 'pendant')
            lamps.push({ x: projX(proj, p.x), y: projY(proj, p.y + p.h * (p.y > 0 ? 0.2 : 0.85), p.z), r: 2.4 * s });
          if (p.stationId) {
            const st = stations.find((q) => q.id === p.stationId);
            if (st) nextStationHits.push({ ...propScreenBox(p, proj), target: st });
          }
          if (p.wall) continue;
          // Mats lie under everyone; hanging lamps are above.
          layers.push({ z: p.h < 0.1 ? -1e6 : p.y > 0 ? 1e6 : p.z + p.d / 2 - (p.solid ? 0 : p.d / 2 + 0.01), draw: () => drawProp(p) });
        }
      }
      stationHits = nextStationHits;

      // What was left lying or standing around.
      thingHits = worldCtrl.getLooseThings().flatMap((thing) => {
        const t = turnBody(thing, turn);
        const parts = turnedParts(t);
        const across = Math.round(t.yawRad / (Math.PI / 2)) % 2 !== 0;
        const box = propScreenBox({ x: t.x, y: t.y, z: t.z, w: across ? t.d : t.w, d: across ? t.w : t.d, h: t.h }, proj);
        if (box.x > cw || box.x + box.w < 0 || box.y > ch || box.y + box.h < 0) return [];
        // On furniture it is drawn right after it, and fades with it when it stands in front of you.
        const on = thing.on && turnBox(thing.on, turn);
        const over = !!on && t.y > 0.9 && on.z > me.z && Math.abs(on.x - me.x) < on.w / 2 + 0.2;
        layers.push({
          z: on ? on.z + on.d / 2 + 0.002 + (t.z - on.z) * 0.001 : t.z + 0.01,
          draw: () => {
            ctx.save();
            if (over) ctx.globalAlpha = 0.45;
            paintParts(ctx, parts, t.x, t.y, t.z, proj, look);
            ctx.restore();
          },
        });
        // A game set on a table is there to be played.
        const st = stations.find((q) => q.id === `set:${thing.id}`);
        if (st && thing.kind === 'item') {
          stationHits.push({ ...box, target: st });
          return [];
        }
        return [{ ...box, target: thing }];
      });

      // Ways out
      const labels: { text: string; x: number; y: number; accent: boolean }[] = [];
      for (const portal of zone.portals) {
        const p = turnPoint(portal.x, portal.z, turn);
        const x = projX(proj, p.x);
        const y = projY(proj, 0, p.z);
        if (x < -80 || x > cw + 80 || y < -80 || y > ch + 80) continue;
        const wide = (portal.kind === 'travel' ? 0.75 : 0.45) * s;
        const deep = Math.max(7, 0.28 * s * kz);
        const hot = hoveredPortalId === portal.id;
        ctx.fillStyle = hot ? 'rgba(247, 185, 85, 0.75)' : portal.kind === 'door' ? 'rgba(74, 52, 40, 0.45)' : 'rgba(201, 130, 74, 0.6)';
        ctx.beginPath();
        ctx.roundRect(x - wide, y - deep, wide * 2, deep * 2, 5);
        ctx.fill();
        nextPortalHits.push({
          x: x - wide,
          y: y - deep - (portal.kind === 'exit' ? 0 : 1.6 * s * ky),
          w: wide * 2,
          h: deep * 2 + (portal.kind === 'exit' ? 0 : 1.6 * s * ky),
          target: portal,
        });
        const named = portal.kind === 'exit' ? 'Go outside' : portal.label.replace(/^To /, '');
        if (street.door?.target !== portal.targetPlaceId || portal.kind !== 'travel')
          labels.push({ text: named, x, y: portal.kind === 'travel' ? y + deep + 10 : y, accent: hot });
      }
      portalHits = nextPortalHits;

      if (lastTarget && !worldCtrl.getRide()) {
        const to = turnPoint(lastTarget.x, lastTarget.z, turn);
        ctx.save();
        ctx.setLineDash([5, 6]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(projX(proj, me.x), projY(proj, 0, me.z));
        ctx.lineTo(projX(proj, to.x), projY(proj, 0, to.z));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.ellipse(projX(proj, to.x), projY(proj, 0, to.z), s * 0.16, s * 0.16 * kz, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const ride = worldCtrl.getRide();
      if (ride && riding) {
        const turns = quarter(riding.yawRad / (Math.PI / 2));
        const parts = turnParts(buildProp(ride.spec.prop, ride.spec.w, ride.spec.d, { ...DEFAULT_PROP_COLORS, accent: '#d9803f' }, 7), turns);
        layers.push({ z: riding.z + 0.01, draw: () => paintParts(ctx, parts, riding.x, 0, riding.z, proj, look) });
      }

      const illustration = illustrationForFlatStyle('auto', art.render);
      const nextHits: WorldActorHit2D[] = [];
      const actorLabels: { actor: WorldStageActor; px: number; y: number; selected: boolean }[] = [];
      for (const actor of snap.actors) {
        if (actor.isPlayer && ride?.spec.seatY === null) continue;
        const ax = projX(proj, actor.x);
        const feet = projY(proj, actor.isPlayer ? actor.y : 0, actor.z);
        if (ax < -figureH || ax > cw + figureH || feet < -20 || feet > ch + figureH) continue;
        const selected = actor.id === selectedNpcId;
        const yawDeg = figureYawDeg(tilted, actor.yawRad);
        const bodyLoop = actor.isPlayer && ride?.spec.prop === 'bike' ? ('seated' as const) : actor.bodyLoop;
        const frame = evaluateRig2DFrame({
          actorId: actor.id,
          pose: actor.pose,
          palette: actor.palette,
          stageWidth: cw,
          stageHeight: ch,
          centerX: ax,
          groundY: feet,
          figureHeightPx: figureH,
          yawDeg,
          representationMode: chibi ? 'chibi' : 'anime',
          showVitalsFx: true,
          elapsedSeconds: animElapsed,
          animationState: { bodyLoop },
          ...(actor.held ? { liveJoints3D: jointsFromPose(actor.pose), stageMetres: true } : {}),
        });
        layers.push({
          z: actor.z,
          draw: () => {
            ctx.save();
            ctx.fillStyle = 'rgba(20, 14, 18, 0.28)';
            ctx.beginPath();
            ctx.ellipse(ax, feet, 0.27 * s, Math.max(4, 0.17 * s * Math.min(1, kz + 0.1)), 0, 0, Math.PI * 2);
            ctx.fill();
            if ((actor.isPlayer && tilted > 0.3) || selected) {
              ctx.strokeStyle = actor.isPlayer ? '#f59e0b' : '#fde68a';
              ctx.lineWidth = 2.4;
              ctx.stroke();
            }
            ctx.restore();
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
          },
        });
        if (actor.isPlayer && act && perch) {
          const joints = jointsFromPose(act.pose);
          const k = figureH / (1.68 * s);
          const facing = ((Math.round(actor.yawRad / (Math.PI / 2)) % 4) + 4) % 4;
          // Things are drawn square to the view, so turn the hands by whatever the body is off by.
          const off = (yawDeg * Math.PI) / 180 - (facing * Math.PI) / 2;
          const hand = (v: { x: number; y: number; z: number }) => ({
            x: (v.x * Math.cos(off) + v.z * Math.sin(off)) * k,
            y: v.y * k,
            z: (v.z * Math.cos(off) - v.x * Math.sin(off)) * k,
          });
          const props = actProps(act, { l: hand(joints.lWrist!), r: hand(joints.rWrist!) }, perch, animElapsed);
          // Figures stand upright whatever the view, and so does what they hold.
          const upright = { ...proj, ky: 1, kz: 0.15, oy: feet - actor.z * s * 0.15 };
          const worktop = (foot: { x: number; z: number; w: number; d: number }) => {
            const { z, d } = turnBox(foot, turn);
            return z + d / 2;
          };
          // Held in front of the body, unless its back is to us.
          layers.push({
            z: actor.z + (facing === 2 ? -0.005 : 0.005),
            draw: () => paintParts(ctx, turnParts(props.held, facing), actor.x, 0, actor.z, upright, look),
          });
          if (perch.on && props.worktop.length)
            layers.push({
              z: worktop(perch.on.foot) + 0.002,
              draw: () => paintParts(ctx, turnParts(props.worktop, perch.on!.turns + turn), actor.x, 0, actor.z, proj, look),
            });
        }
        const headY = frame.joints.head?.y ?? feet - figureH * 0.8;
        actorLabels.push({ actor, px: ax, y: Math.max(46, headY - (frame.headRadiusPx || 14) - 13), selected });
        nextHits.push({
          id: actor.id,
          kind: actor.kind,
          x: ax,
          y: feet - figureH * 0.48,
          radiusX: Math.max(20, figureH * 0.26),
          radiusY: Math.max(30, figureH * 0.54),
        });
      }
      actorHits = nextHits;
      layers.sort((p, q) => p.z - q.z);
      for (const l of layers) l.draw();
      paintNight(ctx, cw, ch, lit, outside ? 0.55 : 0.2, lamps);

      applyWorldStyleFinish2D(canvasEl, snap.renderStyle.surface.overlayPass, cw, ch, chibi ? 'chibi' : 'auto');

      // Render crisp text labels AFTER pixel/style finish so labels stay readable in pixel-art modes.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (act || partner) labels.length = 0;
      const active = !act && !partner && stationHits.find((h) => h.target.id === (hoveredStationId ?? nearestStation?.id));
      if (active) labels.push({ text: active.target.label, x: active.x + active.w / 2, y: Math.max(56, active.y - 12), accent: true });
      ctx.save();
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const l of labels) {
        const tw = ctx.measureText(l.text).width + 14;
        ctx.fillStyle = l.accent ? 'rgba(245, 158, 11, 0.96)' : 'rgba(20, 22, 29, 0.82)';
        ctx.beginPath();
        ctx.roundRect(l.x - tw / 2, l.y - 9, tw, 18, 9);
        ctx.fill();
        ctx.fillStyle = l.accent ? '#14161d' : '#fde6b8';
        ctx.fillText(l.text, l.x, l.y + 0.5);
      }
      ctx.restore();
      for (const al of actorLabels) drawActorLabel(ctx, al.actor, al.px, al.y, al.selected);
      if (swing) {
        const e = (nowMs - swing.since) / 320;
        if (e >= 1) swing = null;
        else {
          const out = 1 - (1 - Math.max(0, e)) ** 2;
          ctx.save();
          ctx.globalAlpha = 1 - out;
          ctx.drawImage(swing.from, swing.way * out * cw * 0.3, 0, cw, ch);
          ctx.restore();
        }
      }
      heads = new Map(actorLabels.map((al) => [al.actor.isPlayer ? session.game!.player.id : al.actor.id, { x: al.px, y: al.y - 12 }]));
      bubbles?.place((who) => heads.get(who) ?? null, cw, ch);
      lastDrawMs = nowMs;
      lastCostMs = performance.now() - drawT0;
    };
    rafId = requestAnimationFrame(loop);
  });

  onDestroy(() => {
    cancelAnimationFrame(rafId);
    shell.free();
    street.record();
  });
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} onblur={clearHeldKeys} />

<section
  class="topdown-stage"
  aria-label={preset.label}
  data-testid={`world-stage-${view}`}
  data-world-mode={view}
  data-turn={turn}
  data-rig-style={activeRenderStyle.id}
  data-rig-cadence={effectiveCadence}
>
  <canvas
    bind:this={canvasEl}
    class="topdown-canvas"
    class:pointer={hoveredAny}
    onclick={handleCanvasClick}
    onpointermove={handlePointerMove}
    onpointerdown={(e) => {
      fingers.down(e);
      startDrag(e);
    }}
    onpointerup={(e) => {
      fingers.up(e);
      drag = null;
    }}
    onpointercancel={(e) => {
      fingers.up(e);
      drag = null;
    }}
    onwheel={(e) => {
      e.preventDefault();
      setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    }}
    onpointerleave={(e) => {
      fingers.up(e);
      drag = null;
      hoveredStationId = null;
      hoveredPortalId = null;
      hoveredAny = false;
      dirty = true;
    }}
  ></canvas>

  <div class="hud-bar" hidden={ui.stageInWorld || !!talkingWith}>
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
      <div class="pill-row" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom out" disabled={zoom <= ZOOM_MIN} onclick={() => setZoom(zoom / 1.2)}>−</button>
        <button type="button" title="Reset zoom" onclick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
        <button type="button" aria-label="Zoom in" disabled={zoom >= ZOOM_MAX} onclick={() => setZoom(zoom * 1.2)}>+</button>
      </div>
      <div class="pill-row" role="group" aria-label="Camera">
        <button type="button" aria-label="Turn left" title="Turn left (Q)" onclick={() => setTurn(turn - 1)}>⟲</button>
        <button type="button" aria-label="Turn right" title="Turn right (R)" onclick={() => setTurn(turn + 1)}>⟳</button>
        <input
          class="tilt"
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={tilt}
          aria-label="Tilt"
          title="Tilt: along the street, or down on it (Page Up, Page Down)"
          oninput={(e) => setTilt(e.currentTarget.valueAsNumber)}
        />
      </div>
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

  {#if !ui.stageInWorld && !talkingWith && !ui.chatOpen}<WorldStreetHud {street} notice={statusNotice} onUse={use} />{/if}

  <div
    class="joystick"
    role="application"
    aria-label="Movement joystick"
    hidden={!!talkingWith}
    onpointerdown={onJoyPointerDown}
    onpointermove={onJoyPointerMove}
    onpointerup={onJoyPointerUp}
    onpointercancel={onJoyPointerUp}
  >
    <div class="joy-knob" style:transform={`translate(${joystickVec.x * 20}px, ${joystickVec.y * 20}px)`}></div>
  </div>

  <SpeechBubbles bind:this={bubbles} />

  <ModHudOverlay surface="world" actorId={session.game?.player.id} age={session.game?.player.age ?? ADULT_AGE} />
</section>

<style>
  [hidden] {
    display: none !important;
  }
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
    touch-action: none;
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
  .tilt {
    width: 4.6rem;
    accent-color: var(--sodium);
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
  @media (pointer: coarse) {
    .pill-row button,
    .hud-select {
      min-height: 44px;
      min-width: 44px;
    }
  }
  @media (max-width: 640px) {
    .hud-left {
      flex: 1;
    }
    .hud-right {
      flex: none;
      flex-direction: column;
      align-items: flex-end;
    }
    .pill-row {
      flex-wrap: nowrap;
      overflow-x: auto;
      max-width: 100%;
      scrollbar-width: none;
    }
    .pill-row button {
      flex: none;
    }
  }
</style>
