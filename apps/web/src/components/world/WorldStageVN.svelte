<script lang="ts">
  import { tellUnplaced } from '../../lib/world/unplaced';
  import { reducedMotionNow } from '../../lib/display';
  import { paintRain, paintSnow, rainAround, snowAround } from '../../lib/world/rain';
  import { skylineAt } from '../../lib/world/skyline';
  import { onDestroy, onMount } from 'svelte';
  import {
    boutOf,
    figureKeyOf,
    isAdultHooksAllowed,
    isLost,
    rigPaletteFromVisualSpec,
    roomsOfPlace,
    standoffOf,
    visualSpecFromCharacter,
    weatherOver,
  } from '@lifesim/bundled';
  import { ADULT_AGE, SLOTS, fmtClock, minuteOfDay } from '@lifesim/engine';
  import { stageCurrentWorldLocation2D } from '../../lib/scene3d/scene3d-bridge';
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
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import type { Interactable } from '../../lib/world/interactables';
  import AnimalCare from './AnimalCare.svelte';
  import HandsHud from './HandsHud.svelte';
  import HoldButton from './HoldButton.svelte';
  import TensePanel from './TensePanel.svelte';
  import FightHud from './FightHud.svelte';
  import SpellBook from './SpellBook.svelte';
  import PutPicker from './PutPicker.svelte';
  import { StreetState } from '../../lib/world/street.svelte';
  import { WorldController } from '../../lib/world/world-controller';
  import ModHudOverlay from '../ModHudOverlay.svelte';
  import { worldStyleOf } from '../../lib/world/world-style';
  import { applyWorldStyleFinish2D, paintVnBackdrop, paintVnWater } from './world-backdrop-2d';
  import { dispatchWorldStation } from './world-station-dispatch';
  import { applyProjectedHandTargetsToRig2DFrame, worldChoreographySession } from '../../lib/rig3d/choreography';
  import { readyForWorldActivity, registerWorldChoreographyProbe, resolveWorldStageVNCast } from './world-choreography-bridge';
  import {
    projectWorldStageSnapshot,
    readSavedDressState,
    resolveVnSpeakerLabel,
    safeWorldDressState,
    setSavedDressState,
    type WorldDressState,
    type WorldStageActor,
  } from './world-stage-state';

  type VnQuickAction = { id: string; label: string; primary?: boolean; onClick: (el: HTMLButtonElement) => void };

  let {
    modalOpen = false,
    picture = undefined,
    ambience = undefined,
    entries = [],
    onInspectNpc,
    onPlayCutscene,
    quickActions = [],
  }: {
    modalOpen?: boolean;
    /** A picture of this exact spot. Without one, the room or street is drawn from the shared plan. */
    picture?: { url: string; dim?: boolean };
    ambience?: string;
    entries?: readonly { seq: number; kind: string; text: string; t: number }[];
    onInspectNpc?: (npcId: string) => void;
    onPlayCutscene?: () => void;
    quickActions?: readonly VnQuickAction[];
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
    return street.area || (g && g.world.places[g.player.location]?.name) || 'World';
  });
  function stageHereIn2DStudio() {
    const g = session.game;
    const ctrl = worldCtrl;
    if (!g || !ctrl) return;
    const place = g.world.places[g.player.location];
    if (!place) return;
    const zone = ctrl.getZone();
    const me = ctrl.getPlayer();
    const isExt = ctrl.isOutside && !street.insideBuilding;
    const placeRooms = roomsOfPlace(place);
    const resolvedRoomId = isExt ? null : (placeRooms.find((r) => r.id === zone.room?.id)?.id ?? placeRooms[0]?.id ?? null);
    const npcs = (isExt ? ctrl.getNpcsPresent() : ctrl.getNpcsInRoom()).slice(0, 3);
    stageCurrentWorldLocation2D({
      game: g,
      place,
      roomId: resolvedRoomId,
      mode: isExt ? 'exterior' : 'interior',
      worldX: isExt ? me.x : 0,
      worldZ: isExt ? me.z : 0,
      view: 'side-2d',
      tilt: 0,
      zoom: 1,
      timeMinutes: minuteOfDay(g.world.time),
      weather: weatherOver(g.world)?.id ?? 'clear',
      actors: [me, ...npcs].map((a) => {
        const ch = a.id === g.player.id ? g.player : g.world.characters[a.id];
        const pal = rigPaletteFromVisualSpec(ch ? visualSpecFromCharacter(ch) : {}, {
          actorId: a.id,
          age: ch?.age ?? ADULT_AGE,
          dressState: 'clothed',
        });
        return {
          id: a.id,
          name: a.name,
          palette: pal,
          x: a.id === me.id ? 0 : Math.max(-2.5, Math.min(2.5, a.x - me.x)),
          y: a.y,
          z: a.id === me.id ? 0 : Math.max(-2, Math.min(2, a.z - me.z)),
          yawRad: a.yawRad,
          clip: a.motion || 'idle',
        };
      }),
    });
  }

  let focusedNpcId = $state<string | null>(null);
  let roomNpcs = $state<WorldStageActor[]>([]);
  let showHistory = $state(false);
  let worldCtrl: WorldController | null = null;
  let boundGame: typeof session.game = null;
  let builtZoneId = '';
  let rafId = 0;
  let dirty = true;
  let lastSig = '';
  /** What's around, offered as choices: here you pick instead of walking up to things. */
  const street = new StreetState(true);
  const around = $derived.by(() => {
    const seen = new Set<string>();
    const out: Interactable[] = [];
    for (const i of street.reach) {
      if (i.kind === 'person' || i.kind === 'seat') continue;
      const key = `${i.kind}|${i.verb}|${i.label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(i);
      if (out.length >= 10) break;
    }
    return out;
  });
  let notice = $state<string | null>(null);
  $effect(() => {
    if (!street.notice) return;
    notice = street.notice;
    street.notice = null;
  });
  $effect(() => {
    if (!notice) return;
    const t = setTimeout(() => (notice = null), 4000);
    return () => clearTimeout(t);
  });
  $effect(() => {
    if (modalOpen) street.record();
  });
  function use(thing: Interactable) {
    // Rooms are chosen, but on the street you walk over first, and that takes effort.
    if (thing.kind !== 'way' && thing.kind !== 'hatch') worldCtrl?.goTo(thing.x, thing.z);
    if (!street.use(thing) && thing.station) dispatchWorldStation(worldCtrl, thing.station, { onNotice: (msg) => (notice = msg) });
    dirty = true;
  }
  let bgImg: HTMLImageElement | null = null;
  let loadedBgUrl = '';
  let choreoActiveLabel = $state<string | null>(null);
  let unsubChoreo: (() => void) | null = null;
  let unregChoreoProbe: (() => void) | null = null;

  $effect(() => {
    const url = picture?.url ?? '';
    if (url === loadedBgUrl) return;
    loadedBgUrl = url;
    if (!url || typeof Image === 'undefined') {
      bgImg = null;
      dirty = true;
      return;
    }
    // Never leave the last place on screen while the next one loads, or if it can't.
    bgImg = null;
    dirty = true;
    const img = new Image();
    img.onload = () => {
      if (loadedBgUrl === url) {
        bgImg = img;
        dirty = true;
      }
    };
    img.src = url;
  });

  $effect(() => {
    void art.id;
    void figureKeyOf(art.render);
    void activeRenderStyle.id;
    void effectiveCadence;
    void activeWear;
    void focusedNpcId;
    dirty = true;
    lastSig = '';
  });

  const roomsInPlace = $derived.by(() => {
    session.version;
    const g = session.game;
    const place = g ? g.world.places[g.player.location] : undefined;
    return place ? roomsOfPlace(place) : [];
  });

  const recentLines = $derived(showHistory ? entries.slice(-14) : entries.slice(-3));
  /** Whoever you are fighting has all your attention. */
  const foeId = $derived.by(() => {
    session.version;
    return session.game ? (boutOf(session.game.world)?.foe ?? standoffOf(session.game.world)?.foe ?? null) : null;
  });
  const focusedNpc = $derived(roomNpcs.find((n) => n.id === (foeId ?? focusedNpcId)) ?? roomNpcs[0] ?? null);
  const holdable = $derived(street.reach.find((i) => i.kind === 'person' && i.target === focusedNpc?.id)?.hold);
  /** Fights and spells take the story's place for as long as they last. */
  const aside = $derived((!!street.fight.view || !!street.magic || !!street.tense) && !showHistory);
  const activeDialogSpeaker = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const panels = g.panels(SLOTS.dialog, { viewer: g.world.playerId });
    return panels.find((p) => p.title && p.title.trim().length > 0)?.title ?? null;
  });
  const activeSpeakerName = $derived(
    resolveVnSpeakerLabel({
      entries,
      focusedNpc,
      dialogSpeaker: activeDialogSpeaker,
    }),
  );

  onMount(() => {
    if (!canvasEl || !session.game) return;
    boundGame = session.game;
    worldCtrl = new WorldController(session.game, activeWear);
    forgetUnplaced = tellUnplaced(() => worldCtrl?.getUnplaced() ?? []);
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
      // Nobody walks here, but people still come and go.
      worldCtrl.step(rawDt, {});
      street.update(worldCtrl);
      const zone = worldCtrl.getZone();
      if (zone.zoneId !== builtZoneId) {
        builtZoneId = zone.zoneId;
        activeRoomId = zone.room.id;
        dirty = true;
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

      const sig = [zone.zoneId, activeRenderStyle.id, effectiveCadence, activeWear, cw, ch, foeId ?? focusedNpcId ?? '', session.version].join('|');
      if (!dirty && !resized && sig === lastSig) {
        const minIdleGapMs = Math.max(120, lastDrawCostMs * 2.5);
        if (!cad.advanced || nowMs - lastDrawMs < minIdleGapMs) return;
      }
      const drawT0 = performance.now();
      dirty = false;
      lastSig = sig;

      const me = worldCtrl.getPlayer();
      const companions = worldCtrl.getNpcsPresent().filter((n) => !worldCtrl!.isOutside || Math.hypot(n.x - me.x, n.z - me.z) < 14);
      const snap = projectWorldStageSnapshot({
        game: session.game,
        zone,
        playerActor: readyForWorldActivity([worldCtrl.getPlayer()], zone.room.id)[0]!,
        secondaryActors: readyForWorldActivity(companions, zone.room.id),
        stations: zone.stations,
        artStyle: art,
        wearMode: activeWear,
        adultAllowed,
        selectedNpcId: foeId ?? focusedNpcId,
        cadenceOverride,
        elapsedSeconds: animElapsed,
      });

      const npcs = snap.actors.filter((a) => !a.isPlayer);
      roomNpcs = npcs;
      const speaker = npcs.find((n) => n.id === snap.activeSpeakerId) ?? npcs[0] ?? null;

      const ctx = canvasEl.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      if (!worldCtrl.diving && bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        // Cover-fit room backdrop
        const scale = Math.max(cw / bgImg.naturalWidth, ch / bgImg.naturalHeight);
        const dw = bgImg.naturalWidth * scale;
        const dh = bgImg.naturalHeight * scale;
        ctx.drawImage(bgImg, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
        ctx.fillStyle = `rgba(15, 23, 42, ${picture?.dim ? 0.46 : 0.18})`;
        ctx.fillRect(0, 0, cw, ch);
      } else {
        const { lineArtAmount, inkColor } = activeRenderStyle.lineArt;
        const look = { ink: lineArtAmount > 0.1 ? inkColor : null, daylight: snap.daylight01, style: worldStyleOf(activeRenderStyle) };
        if (worldCtrl.diving) paintVnWater(ctx, worldCtrl.getOpenWorld(), worldCtrl.getPlayer(), look, snap.sky, cw, ch, animElapsed);
        else
          paintVnBackdrop(
            ctx,
            session.game!,
            zone,
            worldCtrl.getOpenWorld(),
            worldCtrl.getPlayer(),
            look,
            snap.sky,
            cw,
            ch,
            worldCtrl.getLooseThings(),
            skylineAt(session.game!.world, worldCtrl.getPlayer().x, worldCtrl.getPlayer().z),
            worldCtrl.getAnimals(),
            worldCtrl.weightless || worldCtrl.space
              ? {
                  y: worldCtrl.getPlayer().y,
                  turn: worldCtrl.getClearView() ? 2 : 0,
                  rods: worldCtrl.getRods(),
                  far: worldCtrl.getDoorHome() ?? 0,
                }
              : null,
          );
      }

      if (worldCtrl.isOutside && (snap.weatherId === 'rain' || snap.weatherId === 'snow') && !worldCtrl.diving && !reducedMotionNow()) {
        const [eye, patch] = [
          { x: 0, z: 0 },
          { wide: 7, deep: 4, high: 4 },
        ];
        const far = (z: number) => 1 / (1.1 + (z + 2) * 0.3);
        const at = (p: { x: number; y: number; z: number }) => ({ x: cw / 2 + (p.x * far(p.z) * cw) / 3.4, y: ch * (1 - p.y / 4) });
        if (snap.weatherId === 'snow') paintSnow(ctx, snowAround(eye, animElapsed, patch, 170), at, ch / 6, snap.daylight01);
        else paintRain(ctx, rainAround(eye, animElapsed, patch, 150).drops, at, Math.max(0.9, ch / 520), snap.daylight01);
      }

      // Draw crisp bust / upper-body live 2D rigged portraits, projected from shared choreography when active.
      const cast = resolveWorldStageVNCast(snap.actors, speaker, cw, ch, Math.min(0.25, Math.max(rawDt, (nowMs - lastDrawMs) / 1000)), zone.room.id);
      const illustration = illustrationForFlatStyle('auto', art.render);
      for (const entry of cast) {
        ctx.save();
        if (entry.dim) ctx.globalAlpha = 0.86;
        const chibi = activeRenderStyle.bodyShape.chibiMode && !art.render.body;
        const portrait = (groundY: number, ordinary = false) =>
          evaluateRig2DFrame({
            actorId: entry.actor.id,
            pose: entry.actor.pose,
            palette: entry.actor.palette,
            stageWidth: cw,
            stageHeight: ch,
            centerX: entry.cx,
            groundY,
            figureHeightPx: entry.portraitH,
            yawDeg: entry.yawDeg,
            representationMode: chibi && !ordinary ? 'chibi' : 'vn-portrait',
            showVitalsFx: true,
            elapsedSeconds: animElapsed,
            animationState: { bodyLoop: entry.bodyLoop },
            body: ordinary ? undefined : art.render.body?.shape,
          });
        let baseFrame = portrait(entry.groundY);
        // A shorter or taller body keeps the top of its head where an ordinary one has it, clear of the words below.
        if (chibi || art.render.body) {
          const top = (f: typeof baseFrame) => f.joints.head.y - f.headRadiusPx;
          baseFrame = portrait(entry.groundY + top(portrait(entry.groundY, true)) - top(baseFrame));
        }
        const frame = entry.projected ? applyProjectedHandTargetsToRig2DFrame(baseFrame, entry.projected) : baseFrame;
        paintRigActor(
          ctx,
          frame,
          {
            actorId: entry.actor.id,
            label: entry.actor.shortName,
            pose: entry.actor.pose,
            palette: entry.actor.palette,
            actorAge: entry.actor.age,
            yawDeg: entry.yawDeg,
            illustration,
            animationState: { bodyLoop: entry.bodyLoop },
          },
          art,
          1,
        );
        ctx.restore();
      }

      applyWorldStyleFinish2D(canvasEl, snap.renderStyle.surface.overlayPass, cw, ch, 'vn-portrait');
      lastDrawMs = nowMs;
      lastDrawCostMs = performance.now() - drawT0;
    };
    rafId = requestAnimationFrame(loop);
  });

  let forgetUnplaced = () => {};
  onDestroy(() => {
    forgetUnplaced();
    unsubChoreo?.();
    unregChoreoProbe?.();
    cancelAnimationFrame(rafId);
    street.record();
  });
</script>

<section
  class="vn-stage"
  aria-label="Visual Novel Stage"
  data-testid="world-stage-vn"
  data-world-mode="vn"
  data-rig-style={activeRenderStyle.id}
  data-rig-cadence={effectiveCadence}
>
  <div class="vn-viewport">
    <canvas bind:this={canvasEl} class="vn-canvas"></canvas>

    <div class="vn-hud">
      <div class="vn-hud-left">
        <h1 class="stage-title">
          <button type="button" class="title-btn" onclick={(e) => ui.open('place', e.currentTarget)}>{placeName}</button>
        </h1>
        {#if roomsInPlace.length > 1 && !street.area && !street.riding}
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
      <div class="vn-hud-right">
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

    <ModHudOverlay surface="world" actorId={session.game?.player.id} age={session.game?.player.age ?? ADULT_AGE} />
  </div>

  <div class="vn-dialogue-box" class:expanded={showHistory}>
    {#if roomNpcs.length > 0}
      <div class="vn-cast-bar" role="group" aria-label="Characters in room">
        {#each roomNpcs as npc (npc.id)}
          <button
            type="button"
            class="cast-chip"
            class:active={(focusedNpc?.id ?? '') === npc.id}
            onclick={() => {
              focusedNpcId = npc.id;
              dirty = true;
            }}
          >
            {npc.shortName}
          </button>
        {/each}
      </div>
    {/if}
    {#if street.fight.view}<FightHud
        fight={street.fight}
        compact
        told={recentLines
          .slice(-2)
          .map((l) => l.text)
          .join(' ')}
      />{:else if street.tense}<TensePanel {street} compact />{:else if street.magic}<SpellBook {street} compact />{:else if street.putting}<PutPicker
        {street}
        compact
      />{:else if street.caring}<AnimalCare {street} compact />{/if}
    {#if !showHistory && !aside && !street.putting && !street.caring}<HandsHud />{/if}
    {#if (around.length > 0 || street.caster) && !showHistory && !street.putting && !street.caring && !street.magic && !street.fight.view && !street.tense}
      <div class="vn-around" role="group" aria-label="Around you">
        {#each around as thing (thing.id)}
          <button
            type="button"
            class="cast-chip"
            disabled={!!thing.blocked || street.busy}
            title={thing.blocked ?? thing.detail}
            onclick={() => (thing.kind === 'animal' ? street.care(thing.target!) : use(thing))}
          >
            {thing.kind === 'way'
              ? thing.label
              : thing.kind === 'surface'
                ? `Put something on the ${thing.label.toLowerCase()}`
                : `${thing.verb}: ${thing.label}`}
          </button>
        {/each}
        {#if street.caster}<button type="button" class="cast-chip" onclick={() => street.openSpells()}>Spells</button>{/if}
      </div>
    {/if}
    {#if notice}<p class="vn-notice" role="status">{notice}</p>{/if}
    {#if !aside}<div class="vn-dialogue-head">
        <span class="vn-speaker" data-testid="vn-speaker">{activeSpeakerName}</span>
        <div class="vn-actions">
          {#if onPlayCutscene}
            <button type="button" class="vn-cutscene-btn" onclick={onPlayCutscene}>▶ Cutscene</button>
          {/if}
          <button type="button" class="vn-cutscene-btn" data-testid="vn-stage-2d-studio-btn" onclick={stageHereIn2DStudio}> Stage Here (2D) </button>
          <button type="button" class:active={showHistory} aria-pressed={showHistory} onclick={() => (showHistory = !showHistory)}>
            {showHistory ? 'Compact' : 'History'}
          </button>
          {#if focusedNpc && !isLost(session.game?.world.characters[focusedNpc.id])}
            <button
              type="button"
              onclick={(e) => {
                street.greet(focusedNpc.id);
                if (onInspectNpc) onInspectNpc(focusedNpc.id);
                else ui.open('person', e.currentTarget, { id: focusedNpc.id });
              }}
            >
              Interact with {focusedNpc.shortName}
            </button>
            {#if holdable}<HoldButton {street} who={focusedNpc.id} label={holdable} name={focusedNpc.shortName} />{/if}
          {/if}
        </div>
      </div>
      <div class="vn-lines">
        <div class="vn-lines-inner">
          {#if ambience && !showHistory}<p class="vn-ambience">
              {street.drone
                ? `The ${street.drone.label.toLowerCase()} is ${street.drone.metres} m away, with ${Math.round(street.drone.charge * 100)}% left in it.`
                : street.adrift
                  ? `Outside, ${street.adrift.metres} m from the lock${street.adrift.air === null ? '' : `, with ${Math.round(street.adrift.air * 100)}% of your air`}.`
                  : street.space
                    ? street.space === 'course'
                      ? 'Under way, with nothing in the window but where you are going.'
                      : 'In open space, with a kettle.'
                    : street.diving
                      ? 'Under the water.'
                      : street.area
                        ? `Out in the ${street.area.replace(/^the /i, '')}.`
                        : ambience}
            </p>{/if}
          {#each recentLines as line (line.seq)}
            <p class="vn-line {line.kind}">
              {#if line.kind === 'choice'}<time>{fmtClock(line.t)}</time>
              {/if}{line.text}
            </p>
          {/each}
        </div>
      </div>
    {/if}
    {#if quickActions.length > 0 && !showHistory && !aside}
      <div class="vn-choices" role="group" aria-label="Quick choices">
        {#each quickActions.slice(0, 4) as act (act.id)}
          <button type="button" class="vn-choice-btn" class:primary={act.primary} onclick={(e) => act.onClick(e.currentTarget)}>
            {act.label}
          </button>
        {/each}
      </div>
    {/if}
  </div>
</section>

<style>
  .vn-stage {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: var(--asphalt);
  }
  .vn-viewport {
    position: relative;
    flex: 1 1 100%;
    min-height: 0;
    height: 100%;
    overflow: hidden;
  }
  .vn-canvas {
    width: 100%;
    height: 100%;
    display: block;
  }
  .vn-hud {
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
  .vn-hud-left,
  .vn-hud-right {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.28rem;
    pointer-events: auto;
  }
  .vn-hud-left {
    flex-direction: column;
    align-items: flex-start;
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
  .hud-btn,
  .hud-select,
  .cast-chip {
    font-size: 0.7rem;
    padding: 0.2rem 0.48rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(15, 23, 42, 0.8);
    color: #f1f5f9;
    cursor: pointer;
  }
  .pill-row button.active,
  .cast-chip.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .vn-around {
    display: flex;
    flex: none;
    gap: 0.25rem;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .vn-around button {
    flex: none;
  }
  .vn-around button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .vn-notice {
    margin: 0;
    color: var(--sodium);
    font-size: 0.8rem;
  }
  .vn-cast-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .vn-dialogue-box {
    position: absolute;
    bottom: 0.65rem;
    left: 50%;
    transform: translateX(-50%);
    width: min(58rem, calc(100% - 1.1rem));
    max-height: 36%;
    background: rgba(16, 18, 25, 0.84);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-top: 2px solid var(--sodium, #f59e0b);
    border-radius: 12px;
    color: var(--paper, #f8fafc);
    padding: 0.62rem 0.95rem 0.72rem;
    display: flex;
    flex-direction: column;
    gap: 0.36rem;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
    z-index: 4;
  }
  .vn-dialogue-box.expanded {
    max-height: 62%;
  }
  .vn-dialogue-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .vn-speaker {
    display: inline-block;
    font-size: 0.76rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    padding: 0.16rem 0.58rem;
    border-radius: 999px;
    background: var(--sodium, #f59e0b);
    color: var(--ink-on-accent, #14161d);
  }
  .vn-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.28rem;
  }
  .vn-actions button {
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0.2rem 0.54rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background: rgba(255, 255, 255, 0.09);
    color: #f8fafc;
    cursor: pointer;
  }
  .vn-actions button.active,
  .vn-actions .vn-cutscene-btn {
    border-color: color-mix(in srgb, var(--sodium) 65%, transparent);
    color: #fde68a;
  }
  /* Reversed so it opens scrolled to the newest line, whatever the text size. */
  .vn-lines {
    display: flex;
    flex-direction: column-reverse;
    min-height: 2.8em;
    overflow-y: auto;
    font-family: var(--story);
    font-size: 0.91rem;
    line-height: 1.4;
  }
  .vn-lines-inner {
    display: flex;
    flex-direction: column;
    gap: 0.24rem;
  }
  .vn-ambience,
  .vn-line {
    margin: 0;
  }
  .vn-ambience {
    font-style: italic;
    color: #cbd5e1;
    font-size: 0.85rem;
  }
  .vn-line.choice {
    color: #fde68a;
    font-size: 0.81rem;
  }
  .vn-line time {
    color: #94a3b8;
    margin-right: 0.4rem;
    font-variant-numeric: tabular-nums;
  }
  .vn-choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    padding-top: 0.15rem;
  }
  .vn-choice-btn {
    font-size: 0.74rem;
    font-weight: 650;
    padding: 0.22rem 0.62rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background: rgba(24, 28, 38, 0.88);
    color: #f8fafc;
    cursor: pointer;
  }
  .vn-choice-btn.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  @media (pointer: coarse) {
    .pill-row button,
    .hud-btn,
    .hud-select,
    .cast-chip,
    .vn-actions button,
    .vn-choice-btn {
      min-height: 44px;
    }
  }
  /* One row of rooms that scrolls, so the toolbar below it stays clear. */
  @media (max-width: 640px) {
    .vn-hud-left {
      flex: 1;
      flex-wrap: nowrap;
      min-width: 0;
    }
    .pill-row {
      flex-wrap: nowrap;
      max-width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .pill-row button {
      flex: none;
    }
  }
  @media (max-width: 520px) {
    .vn-dialogue-box {
      width: calc(100% - 0.7rem);
      bottom: 0.4rem;
      max-height: 44%;
      padding: 0.48rem 0.68rem 0.56rem;
    }
  }
  @media (max-height: 450px) and (orientation: landscape) {
    .vn-dialogue-box {
      bottom: 0.32rem;
      max-height: 46%;
      padding: 0.32rem 0.68rem 0.38rem;
      gap: 0.2rem;
    }
    .vn-lines {
      font-size: 0.81rem;
      line-height: 1.28;
    }
  }
</style>
