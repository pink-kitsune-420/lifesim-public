<script lang="ts">
  import { isWalkableWorldMode } from '../lib/world/world-view-mode';
  import WorldChat from './world/WorldChat.svelte';
  import { worldTalk } from '../lib/world/world-talk';
  import { onDestroy, tick, type Component } from 'svelte';
  import {
    assetStore,
    buildAdaptiveLiveCutscene,
    garmentPieces,
    garmentMoves,
    currentRoomOf,
    currentSpotOf,
    dirtyDishesAt,
    enterSpot,
    floorplanOfPlace,
    furnitureInPlace,
    loadStoredAssets,
    npcLocationOf,
    roomIdForOption,
    roomsOfPlace,
    spotIdForOption,
    vehicleCargoSummary,
    walkToNpc,
    worldKitOf,
  } from '@lifesim/bundled';
  import { eventPicture, placePicture, previewAvatar, previewBackdrop } from '../lib/hosted-art';
  import { fmtClock, fmtDuration, fmtHours, inWindow, minuteOfDay, WEEKDAYS } from '@lifesim/engine';
  import { launchersForView, openLauncher } from '../lib/navigation';
  import { session } from '../lib/session.svelte';
  import { feed, initials } from '../lib/view';
  import { pictureFile } from '../lib/pictures';
  import { skyAt } from '../lib/sky';
  import { shortActorLabel } from './world/world-stage-state';
  import { ui } from '../lib/ui.svelte';
  import { workspace } from '../lib/workspace.svelte';
  import { SLOTS, type SharedActivity, type BackdropMenuItem } from '@lifesim/engine';
  import type { ActionView } from '../lib/shortcuts';
  import CutscenePlayerModal from './CutscenePlayerModal.svelte';
  import ResidentRow from './ResidentRow.svelte';
  import ActivityChoices from './ActivityChoices.svelte';
  import Workspace from './Workspace.svelte';
  import SlotPanel from './SlotPanel.svelte';
  import GarmentRoom from './GarmentRoom.svelte';
  let arranging = $state(false);
  let garmentButton = $state<HTMLButtonElement>();
  function closeGarments() {
    arranging = false;
    void tick().then(() => garmentButton?.focus());
  }
  import InteriorMap, { type SpotQuickAction } from './InteriorMap.svelte';
  import ExteriorMap from './ExteriorMap.svelte';
  let WorldStage3DComp = $state<Component<{ mode: '3d' | '2.5d'; modalOpen?: boolean; onInspectNpc?: (id: string) => void }> | null>(null);
  let world3dError = $state<string | null>(null);
  $effect(() => {
    if ((ui.worldViewMode === '3d' || ui.worldViewMode === '2.5d') && !WorldStage3DComp) {
      world3dError = null;
      import('./WorldStage3D.svelte').then((m) => (WorldStage3DComp = m.default)).catch(() => (world3dError = 'Could not load 3D stage.'));
    }
  });
  import { streetPosition } from '../lib/world/world-controller';
  import WorldStage2D from './world/WorldStage2D.svelte';
  import WorldStageVN from './world/WorldStageVN.svelte';

  // The scene: the place's picture with its name as a button, the faces of who is here, then the story so far.

  let {
    activities,
    view,
    dockOptionKeys = [],
    modalOpen = false,
  }: {
    activities: SharedActivity[];
    view: ActionView;
    dockOptionKeys?: string[];
    modalOpen?: boolean;
  } = $props();
  let feedEl: HTMLElement | undefined = $state();
  // Story-first default: keep narrative prose generous and unclipped; 2D floorplan & Town Map live in sidebar or 1-click toggle.
  let showMap = $state(false);
  let mapMode = $state<'auto' | 'interior' | 'town'>('auto');
  let activeCutscene = $state<ReturnType<typeof buildAdaptiveLiveCutscene> | null>(null);
  const mapOpenOnDesktop = $derived(!ui.narrow && !!workspace.data.panels.find((p) => p.id === 'life.map')?.open);
  let assetTick = $state(0);
  const offAssets = assetStore.onChange(() => assetTick++);
  onDestroy(() => offAssets());

  let loadedAssetsFor: object | null = null;
  $effect(() => {
    const g = session.game;
    if (!g || g === loadedAssetsFor) return;
    loadedAssetsFor = g;
    void loadStoredAssets(g).then((n) => {
      if (n > 0) assetTick++;
    });
  });

  /** A portrait from an avatar mod, if one is ready (T-703); re-read when pictures arrive. */
  const pics = $derived.by(() => {
    session.version;
    const g = session.game!;
    return new Map(g.presentAt(g.player.location, g.player.id).map((c) => [c.id, previewAvatar(g, c.id)]));
  });
  const pic = (id: string) => pics.get(id);

  /** Just loaded a save: where things stand (T-1104), until the player carries on or does anything. */
  const previously = $derived.by(() => {
    session.version;
    if (!session.welcomeBack) return [];
    const g = session.game!;
    const who = { viewer: g.world.playerId };
    const cards = g.panels(SLOTS.previously, who);
    const next = g
      .panels(SLOTS.commitments, who)
      .filter((p) => p.dueAt !== undefined)
      .sort((a, b) => a.dueAt! - b.dueAt!)[0];
    const reminders = g.panels(SLOTS.notes, who).filter((p) => p.opens !== 'goals');
    return [...cards, ...(next ? [next] : []), ...reminders];
  });

  /** The conversation going on where you stand. */
  const talkPanel = $derived.by(() => {
    session.version;
    const g = session.game!;
    return worldTalk(g.panels(SLOTS.dialog, { viewer: g.world.playerId }), ui.worldViewMode);
  });

  const v = $derived.by(() => {
    session.version;
    assetTick;
    const g = session.game!;
    const me = g.player;
    const place = g.place(me.location);
    const rooms = roomsOfPlace(place);
    const activeRoom = rooms.length ? currentRoomOf(g, place.id) : undefined;
    const garments = garmentPieces(g);
    const floor = garments.filter((p) => p.here);
    const pickups = floor.length
      ? garmentMoves(g)
          .filter((o) => o.move.mode === 'collect' && floor.some((p) => p.serial === o.move.serial))
          .map((o) => ({ ...o, support: floor.find((p) => p.serial === o.move.serial)?.support }))
      : [];
    const activeSpot = rooms.length ? currentSpotOf(g, place.id) : undefined;
    const mod = minuteOfDay(g.world.time);
    const weather = g.world.flags.weather as { id: string } | undefined;
    const primaryByWho = new Map(view.people.filter((p) => p.primary).map((p) => [p.who, p.primary!]));
    const people = g.presentAt(place.id, me.id).map((c) => {
      const name = g.displayName(me.id, c.id);
      const known = !!g.rel(me.id, c.id).flags.knowsName;
      const loc = rooms.length > 1 ? npcLocationOf(g, place, c.id) : undefined;
      return {
        id: c.id,
        name,
        known,
        talk: primaryByWho.get(c.id),
        short: known ? name.split(' ')[0]! : shortActorLabel(name, false),
        roomId: loc?.roomId,
        roomName: loc?.room.name,
        spotId: loc?.spotId,
        spotName: loc?.spot.name,
        busy: !!loc?.busy,
      };
    });
    const floorplan = rooms.length > 1 ? floorplanOfPlace(place) : null;
    const mapNpcs = floorplan
      ? people
          .filter((p): p is typeof p & { roomId: string; spotId: string; spotName: string } => !!p.roomId && !!p.spotId && !!p.spotName)
          .map((p) => ({
            id: p.id,
            name: p.name,
            short: p.short,
            roomId: p.roomId,
            spotId: p.spotId,
            spotName: p.spotName,
            busy: p.busy,
          }))
      : [];
    const dirtyDishes = place.owner === me.id && place.tags.includes('kitchen') ? dirtyDishesAt(g, place.id) : 0;
    const atHome = place.owner === me.id && place.tags.includes('home');
    const canFurnish = atHome && !place.tags.includes('dorm');
    const placedFurniture = canFurnish ? furnitureInPlace(g, place.id) : [];
    const parkedHere = vehicleCargoSummary(g, me.id).filter((vc) => vc.here);

    const peopleInRoom = activeRoom ? people.filter((p) => p.roomId === activeRoom.id) : people;
    const peopleElsewhere = activeRoom ? people.filter((p) => p.roomId !== activeRoom.id) : [];

    // Build crisp, object-first 1-click Spot Action Bar buttons from the unified launcher registry + spot options
    const spotActions: SpotQuickAction[] = [];
    if (floorplan && activeRoom) {
      const sid = activeSpot?.id ?? '';
      const rid = activeRoom.id;
      const seenLabels = new Set<string>();
      const pushAct = (a: SpotQuickAction) => {
        if (spotActions.length >= 4 || seenLabels.has(a.label)) return;
        seenLabels.add(a.label);
        spotActions.push(a);
      };

      const spotLaunchers = launchersForView(g, view, 'spot', { room: activeRoom, spot: activeSpot ?? null });

      // 1. Primary venue launchers relevant to this exact spot/room (Kitchen, Training, Health, Shop, Games)
      for (const l of spotLaunchers.venue) {
        const label = l.id === 'core.kitchen' && dirtyDishes > 0 && sid === 'sink' ? `Wash Dishes (${dirtyDishes})…` : (l.compactLabel ?? l.label);
        pushAct({
          id: l.id,
          label,
          primary: spotActions.length === 0,
          onClick: (el) => openLauncher(l, el),
        });
      }

      // 2. Direct enabled options for this exact spot, then room (skip on desktop when venue launchers already fill the spot bar)
      const localEnabled = view.solo.filter((o) => o.enabled && o.category !== 'Phone' && o.category !== 'Time' && o.category !== 'Travel');
      const spotMatched = localEnabled.filter((o) => {
        const r = roomIdForOption(place, o);
        if (r !== rid) return false;
        const sp = spotIdForOption(place, rid, o);
        return sp === sid || sp === null;
      });
      const maxSpotOpts = ui.narrow ? 3 : 2;
      let addedOpts = 0;
      for (const opt of spotMatched) {
        if (addedOpts >= maxSpotOpts) break;
        const isCookOpt = opt.actionId.endsWith('.cook');
        if (isCookOpt && seenLabels.has('Open Kitchen…')) continue;
        addedOpts++;
        pushAct({
          id: 'opt:' + opt.key,
          label: opt.label,
          detail: opt.minutes > 0 ? fmtDuration(opt.minutes) : undefined,
          primary: spotActions.length === 0,
          onClick: () => {
            if (isCookOpt) {
              ui.open('kitchen');
            } else {
              ui.close();
              void session.perform(opt.key);
            }
          },
        });
      }

      // 3. Place tools from the unified registry (Storage/Fridge/Wardrobe, Furnish…) + parked vehicle trunk
      for (const tool of spotLaunchers.placeTools) {
        pushAct({
          id: tool.id,
          label: tool.compactLabel ?? tool.label,
          primary: spotActions.length === 0,
          onClick: (el) => openLauncher(tool, el),
        });
      }
      if (parkedHere.length > 0 && spotActions.length < 4) {
        pushAct({
          id: 'open-trunk',
          label: `${parkedHere[0]!.label} Trunk…`,
          onClick: (el) => ui.open('storage', el, { id: 'vehicle' }),
        });
      }
    }

    const dockShown = view.shortcuts.slice(0, workspace.shortcutCount);
    const activeDockOptionKeys = new Set([...dockOptionKeys, ...dockShown.flatMap((s) => ('option' in s ? [s.option.key] : []))]);
    const activeDockLauncherIds = new Set(dockShown.flatMap((s) => ('launcher' in s ? [s.launcher.id] : [])));
    const dockOptionLabels = new Set(dockShown.flatMap((s) => ('option' in s ? [s.option.label.toLowerCase()] : [])));
    const quickStripActions = spotActions.filter((act) => {
      // Only Text mode shows the Dock; elsewhere this is the one place these actions appear.
      if (ui.worldViewMode !== 'text') return true;
      if (act.id.startsWith('opt:') && activeDockOptionKeys.has(act.id.slice(4))) return false;
      if (activeDockLauncherIds.has(act.id)) return false;
      if (dockOptionLabels.has(act.label.toLowerCase())) return false;
      return true;
    });
    // Hide duplicate spot actions on InteriorMap if already visible in Dock
    const mapSpotActions = spotActions.filter((act) => {
      if (act.id.startsWith('opt:')) {
        const key = act.id.slice(4);
        if (activeDockOptionKeys.has(key)) return false;
      }
      if (activeDockLauncherIds.has(act.id)) return false;
      return true;
    });

    return {
      place,
      rooms,
      activeRoom,
      pickups,
      arrange: me.homeId === place.id && place.owner === me.id && garments.some((p) => p.here || p.kind === 'person'),
      activeSpot,
      floorplan,
      mapNpcs,
      placedFurniture,
      spotActions,
      mapSpotActions,
      quickStripActions,
      canFurnish,
      dirtyDishes,
      peopleInRoom,
      peopleElsewhere,
      sceneActions: g.panels(SLOTS.sceneActions, { viewer: me.id }),
      // A picture of the place (T-806), if a mod draws them, and what you can do with it.
      event: eventPicture(g),
      backdrop: previewBackdrop(g, place.id),
      pictureMenu: session.hidePictures ? [] : g.backdropMenu(place.id),
      district: g.world.districts[place.district]?.name,
      open: g.isOpen(place),
      ambience: activeRoom && rooms.length > 1 ? activeRoom.description : place.ambience?.find((a) => inWindow(mod, a.from, a.to))?.text,
      sky: skyAt(mod, weather?.id),
      people,
      entries: feed(g),
    };
  });

  let lastMapPlaceId = '';
  $effect(() => {
    const pid = v.place.id;
    if (pid !== lastMapPlaceId) {
      lastMapPlaceId = pid;
      mapMode = 'auto';
    }
  });

  const canShowFloorplan = $derived(!!v.floorplan && !!v.activeRoom);
  // Out on the street the town map is the useful one. The drawer opening is what makes this look again.
  const onStreet = $derived.by(() => {
    void session.version;
    void ui.worldViewMode;
    void ui.stageDrawer;
    return !!session.game && !!streetPosition(session.game);
  });
  const preferInterior = $derived(canShowFloorplan && v.place.viewpoint !== 'exterior' && !onStreet);
  const activeMapView = $derived<'interior' | 'town'>(
    mapMode === 'auto' ? (preferInterior ? 'interior' : 'town') : mapMode === 'interior' && canShowFloorplan ? 'interior' : 'town',
  );
  const showInlineMapToggle = $derived(!mapOpenOnDesktop);

  function switchSpot(roomId: string, spotId?: string) {
    session.mutate((g) => {
      enterSpot(g, g.player.location, roomId, spotId);
    });
  }

  function stepToNpc(npcId: string) {
    session.mutate((g) => {
      walkToNpc(g, npcId);
    });
  }

  function walkAndInspectNpc(npcId: string, fromEl?: HTMLElement | null) {
    stepToNpc(npcId);
    ui.open('person', fromEl ?? null, { id: npcId });
  }

  function stepOutside(fromEl?: HTMLElement | null) {
    ui.open('act', fromEl ?? null, { path: ['Go'] });
  }

  // Newest line in view.
  $effect(() => {
    v.entries.length;
    session.version;
    feedEl?.scrollTo({ top: feedEl.scrollHeight });
  });

  // The picture's menu (T-806) and mobile scene menu.
  let menuOpen = $state(false);
  let mobileToolsOpen = $state(false);
  let picMsg = $state<string | null>(null);
  let fileEl: HTMLInputElement | undefined = $state();
  let fileFor: (BackdropMenuItem & { by: string }) | null = null;

  async function pick(m: BackdropMenuItem & { by: string }) {
    menuOpen = false;
    picMsg = null;
    if (m.confirm && !confirm(m.confirm)) return;
    if (m.file) {
      fileFor = m;
      fileEl?.click();
      return;
    }
    picMsg = await session.chooseBackdrop(v.place.id, m.by, m.id);
  }
  async function picked() {
    const f = fileEl?.files?.[0];
    if (fileEl) fileEl.value = '';
    if (!f || !fileFor) return;
    try {
      picMsg = await session.chooseBackdrop(v.place.id, fileFor.by, fileFor.id, await pictureFile(f));
    } catch (err) {
      picMsg = (err as Error).message;
    }
  }

  const dayName = (d: number) => `${WEEKDAYS[d % 7]}, day ${d + 1}`;
</script>

<svelte:window
  onkeydowncapture={(e) => {
    if (e.key === 'Escape' && (menuOpen || mobileToolsOpen)) {
      e.preventDefault();
      e.stopPropagation();
      menuOpen = false;
      mobileToolsOpen = false;
    } else if (e.key === 'Escape' && !modalOpen && ui.stageDrawer && !document.querySelector('dialog:modal')) {
      e.preventDefault();
      e.stopPropagation();
      ui.closeStageDrawer();
    }
  }}
/>

<Workspace {modalOpen}>
  {#snippet map()}
    <div class="side-map-bar">
      {#if canShowFloorplan}
        <div class="map-mode-switch" role="group" aria-label="Map view mode">
          <button
            type="button"
            class="map-mode-btn"
            class:active={activeMapView === 'interior'}
            aria-pressed={activeMapView === 'interior'}
            onclick={() => (mapMode = 'interior')}
          >
            Floorplan
          </button>
          <button
            type="button"
            class="map-mode-btn"
            class:active={activeMapView === 'town'}
            aria-pressed={activeMapView === 'town'}
            onclick={() => (mapMode = 'town')}
          >
            Town Map
          </button>
        </div>
      {:else}
        <span class="map-mode-title">Town Map{v.district ? ` · ${v.district}` : ''}</span>
      {/if}
    </div>
    {#if activeMapView === 'interior' && v.floorplan && v.activeRoom}
      <InteriorMap
        place={v.place}
        layout={v.floorplan}
        activeRoomId={v.activeRoom.id}
        activeSpot={v.activeSpot}
        npcs={v.mapNpcs}
        placedFurniture={v.placedFurniture}
        spotActions={v.mapSpotActions}
        dirtyDishes={v.dirtyDishes}
        onSelectSpot={switchSpot}
        onSelectNpc={walkAndInspectNpc}
        onFrontDoor={stepOutside}
      />
    {:else}
      <ExteriorMap {view} compact onOpenGo={(el) => ui.open('act', el, { path: ['Go'] })} />
    {/if}
  {/snippet}
  {#snippet people()}
    <section class="people" aria-label="People here">
      {#if v.people.length === 0}
        <p class="nobody">Nobody else is here.</p>
      {:else if v.rooms.length > 1 && v.peopleInRoom.length > 0 && v.peopleElsewhere.length > 0}
        <div class="people-groups">
          <div class="people-group">
            <span class="people-kicker">In {v.activeRoom?.name}</span>
            <ul>
              {#each v.peopleInRoom as p (p.id)}
                <li>
                  <ResidentRow
                    name={p.known ? p.name : p.name.charAt(0).toUpperCase() + p.name.slice(1)}
                    label={p.short}
                    sceneId={p.id}
                    roomHint={p.spotName}
                    beforeTalk={() => stepToNpc(p.id)}
                    talk={p.talk}
                    expanded={ui.pop?.kind === 'person' && ui.pop.id === p.id}
                    inspect={(from) => walkAndInspectNpc(p.id, from)}
                  >
                    {#snippet portrait()}
                      {#if pic(p.id)}<img class="avatar pic" src={pic(p.id)} alt="" />{:else}<span
                          class="avatar"
                          class:known={p.known}
                          aria-hidden="true"
                        >
                          {p.known ? initials(p.name) : ''}
                        </span>{/if}
                    {/snippet}
                  </ResidentRow>
                </li>
              {/each}
            </ul>
          </div>
          <div class="people-group">
            <span class="people-kicker elsewhere">Elsewhere in {v.place.name}</span>
            <ul>
              {#each v.peopleElsewhere as p (p.id)}
                <li>
                  <ResidentRow
                    name={p.known ? p.name : p.name.charAt(0).toUpperCase() + p.name.slice(1)}
                    label={p.short}
                    sceneId={p.id}
                    roomHint={p.roomName}
                    beforeTalk={() => stepToNpc(p.id)}
                    talk={p.talk}
                    expanded={ui.pop?.kind === 'person' && ui.pop.id === p.id}
                    inspect={(from) => walkAndInspectNpc(p.id, from)}
                  >
                    {#snippet portrait()}
                      {#if pic(p.id)}<img class="avatar pic" src={pic(p.id)} alt="" />{:else}<span
                          class="avatar"
                          class:known={p.known}
                          aria-hidden="true"
                        >
                          {p.known ? initials(p.name) : ''}
                        </span>{/if}
                    {/snippet}
                  </ResidentRow>
                </li>
              {/each}
            </ul>
          </div>
        </div>
      {:else}
        <ul>
          {#each v.people as p (p.id)}
            <li>
              <ResidentRow
                name={p.known ? p.name : p.name.charAt(0).toUpperCase() + p.name.slice(1)}
                label={p.short}
                sceneId={p.id}
                roomHint={v.rooms.length > 1 ? (p.roomId === v.activeRoom?.id ? p.spotName : p.roomName) : undefined}
                beforeTalk={v.rooms.length > 1 ? () => stepToNpc(p.id) : undefined}
                talk={p.talk}
                expanded={ui.pop?.kind === 'person' && ui.pop.id === p.id}
                inspect={(from) => walkAndInspectNpc(p.id, from)}
              >
                {#snippet portrait()}
                  {#if pic(p.id)}<img class="avatar pic" src={pic(p.id)} alt="" />{:else}<span
                      class="avatar"
                      class:known={p.known}
                      aria-hidden="true"
                    >
                      {p.known ? initials(p.name) : ''}
                    </span>{/if}
                {/snippet}
              </ResidentRow>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/snippet}
  {#snippet scene()}
    <div class="scene" class:visual-mode={ui.worldViewMode !== 'text'}>
      {#if ui.worldViewMode === '3d' || ui.worldViewMode === '2.5d'}
        {#if WorldStage3DComp}
          <WorldStage3DComp mode={ui.worldViewMode} {modalOpen} onInspectNpc={(id) => walkAndInspectNpc(id)} />
        {:else if world3dError}
          <p role="alert" style="padding:1rem;color:var(--bad);">{world3dError}</p>
        {:else}
          <p role="status" style="padding:1rem;color:var(--muted);">Loading 3D world…</p>
        {/if}
      {:else if ui.worldViewMode === 'side-2d' || ui.worldViewMode === 'angled-2d' || ui.worldViewMode === 'top-down'}
        <WorldStage2D view={ui.worldViewMode} {modalOpen} onInspectNpc={(id) => walkAndInspectNpc(id)} />
      {:else if ui.worldViewMode === 'vn'}
        <WorldStageVN
          {modalOpen}
          picture={session.game ? placePicture(session.game, v.place.id, onStreet) : undefined}
          ambience={onStreet ? `Out on the street by ${v.place.name}.` : v.ambience}
          entries={v.entries}
          onInspectNpc={(id) => walkAndInspectNpc(id)}
          onPlayCutscene={() =>
            session.game &&
            (activeCutscene = { ...buildAdaptiveLiveCutscene(session.game), ...(v.backdrop?.url ? { backdropUrl: v.backdrop.url } : {}) })}
          quickActions={v.quickStripActions}
        />
      {:else}
        <div class="backdrop-shell">
          <figure
            class="backdrop"
            class:hasActivities={activities.length > 0}
            class:withMap={!!v.floorplan && showMap}
            style:--sky-top={v.sky.top}
            style:--sky-horizon={v.sky.horizon}
          >
            {#if v.event?.activity === 'leak' && v.event.asset && !v.backdrop?.supplied}
              <img src={v.event.asset} alt={v.event.label} />
            {:else if v.backdrop}
              <img class:dim={v.backdrop.dim} src={v.backdrop.url} alt={v.backdrop.alt ?? `Picture of ${v.place.name}`} />
              {#if v.backdrop.note}<figcaption>{v.backdrop.note}</figcaption>{/if}
            {:else if !session.hidePictures}
              <!-- No picture (M15 draws them): the sky at this hour over a plain street. -->
              <svg class="placeholder" viewBox="0 0 800 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <rect width="800" height="220" fill="var(--sky-top)" />
                <rect y="90" width="800" height="130" fill="var(--sky-horizon)" opacity="0.55" />
                <path
                  d={worldKitOf(session.game!.world)
                    ? 'M0 220V150l34-34 34 34v14l40-44 40 44h20V96l16-40 16 40v68l44-36 44 36v56zM440 220v-60l38-42 38 42 30-30 30 30v-22l36-38 36 38v22l50-14v74z'
                    : 'M0 220V120h70V96h60v24h40V80h90v40h50V104h80v116zM470 220V110h60V86h80v34h40V98h70v122z'}
                  fill="var(--sunken)"
                  opacity="0.55"
                />
              </svg>
            {/if}
            {#if v.event && !modalOpen}{#key v.event.key}
                <div class="moment-art" role="img" aria-label={v.event.label}>
                  {#if v.event.portrait}<img class="cast" src={v.event.portrait} alt="" />{:else if v.event.who}<span class="cast-word">
                      {v.event.who}
                    </span>{/if}
                  {#if v.event.asset && v.event.activity !== 'leak'}<img class="prop" src={v.event.asset} alt="" />
                  {/if}
                </div>
              {/key}{/if}
            <div class="overlay">
              <h1>
                <button class="place-name" aria-expanded={ui.pop?.kind === 'place'} onclick={(e) => ui.open('place', e.currentTarget)}>
                  {v.place.name}
                </button>
                {#if v.activeRoom}
                  <span class="room-tag">· {v.activeRoom.name}</span>
                {/if}
              </h1>
              <p class="where">
                {v.district}{#if v.place.hours}<span class:closed={!v.open}>
                    {v.open ? ` · open ${fmtHours(v.place.hours)}` : ` · closed now (${fmtHours(v.place.hours)})`}
                  </span>{/if}
              </p>
            </div>
            <div class="backdrop-tools">
              {#if v.backdrop?.url || v.event}
                <span class="cg-badge" aria-hidden="true">CG</span>
              {/if}
              <button
                type="button"
                class="art-shortcut cg-play-btn"
                title="Play live character-driven cutscene of this moment"
                onclick={() =>
                  session.game &&
                  (activeCutscene = { ...buildAdaptiveLiveCutscene(session.game), ...(v.backdrop?.url ? { backdropUrl: v.backdrop.url } : {}) })}
              >
                ▶ <span class="tool-label">Animated CG</span>
              </button>
              <button
                type="button"
                class="art-shortcut desktop-tool"
                title="Generate or manage scene & room art"
                onclick={() => ui.openHub('settings', 'pictures')}
              >
                🎨 Art
              </button>
              {#if v.pictureMenu.length}
                <button
                  class="pic-button desktop-tool"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onclick={() => {
                    menuOpen = !menuOpen;
                    mobileToolsOpen = false;
                  }}
                >
                  Picture ⋯
                </button>
              {/if}
              <button
                type="button"
                class="pic-button mobile-scene-trigger"
                aria-label="Scene art & picture menu"
                aria-haspopup="menu"
                aria-expanded={mobileToolsOpen}
                onclick={() => {
                  mobileToolsOpen = !mobileToolsOpen;
                  menuOpen = false;
                }}
              >
                ⋯
              </button>
            </div>
            {#if v.people.length > 0}
              <div class="hero-cast-strip" role="group" aria-label="People in this scene">
                {#each v.people.slice(0, 4) as p (p.id)}
                  <button
                    type="button"
                    class="hero-cast-chip"
                    title="Inspect or talk to {p.short}"
                    onclick={(e) => walkAndInspectNpc(p.id, e.currentTarget)}
                  >
                    {#if pic(p.id)}<img src={pic(p.id)} alt="" />{:else}<span class="hero-cast-init">{initials(p.name)}</span>{/if}
                    <span class="hero-cast-name">{p.short}</span>
                  </button>
                {/each}
              </div>
            {/if}
            <input
              class="visually-hidden"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              tabindex="-1"
              aria-hidden="true"
              bind:this={fileEl}
              onchange={picked}
            />
          </figure>
          {#if mobileToolsOpen}
            <ul class="pic-menu mobile-tools-menu" role="menu" aria-label="Scene tools">
              <li role="none">
                <button
                  role="menuitem"
                  onclick={() => {
                    mobileToolsOpen = false;
                    ui.openHub('settings', 'pictures');
                  }}
                >
                  🎨 Pictures &amp; Art
                </button>
              </li>
              {#each v.pictureMenu as m (m.by + m.id)}
                <li role="none">
                  <button
                    role="menuitem"
                    onclick={() => {
                      mobileToolsOpen = false;
                      void pick(m);
                    }}
                  >
                    {m.label}
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          {#if v.pictureMenu.length && menuOpen}
            <ul class="pic-menu" role="menu" aria-label="Picture">
              {#each v.pictureMenu as m (m.by + m.id)}
                <li role="none"><button role="menuitem" onclick={() => pick(m)}>{m.label}</button></li>
              {/each}
            </ul>
          {/if}
        </div>
        {#if v.arrange || v.pickups.length}
          <div class="room-bar" role="group" aria-label="Garments in this room">
            <div class="room-pills">
              {#if v.arrange}
                <button type="button" class="room-pill map-pill" bind:this={garmentButton} aria-haspopup="dialog" onclick={() => (arranging = true)}>
                  Room garments{v.pickups.length ? ' · ' + v.pickups.length : ''}
                </button>
              {/if}
              {#each v.pickups as option (option.key)}
                <button
                  type="button"
                  class="room-pill"
                  disabled={!option.enabled}
                  title={option.reason}
                  onclick={() =>
                    session.mutate((g) => {
                      g.perform(option.key);
                    })}
                >
                  {option.label} #{option.move.serial}{option.support ? ' · ' + option.support.label : ''}
                </button>
                {#if !option.enabled}<small>{option.reason}</small>{/if}
              {/each}
            </div>
          </div>
        {/if}
        {#if v.rooms.length > 1}
          <nav class="room-bar" aria-label="Interior rooms">
            <div class="room-pills">
              {#each v.rooms as room (room.id)}
                <button
                  type="button"
                  class="room-pill"
                  class:active={v.activeRoom?.id === room.id}
                  aria-current={v.activeRoom?.id === room.id ? 'location' : undefined}
                  onclick={() => switchSpot(room.id)}
                >
                  {room.name}
                </button>
              {/each}
            </div>
            {#if v.floorplan && showInlineMapToggle}
              <button type="button" class="room-pill map-pill" class:active={showMap} aria-expanded={showMap} onclick={() => (showMap = !showMap)}>
                {showMap ? 'Hide 2D Map' : '2D Map'}
              </button>
            {/if}
          </nav>
          {#if !showMap && v.activeRoom && v.quickStripActions.length > 0}
            <div class="room-quick-strip" role="group" aria-label="Quick actions in {v.activeRoom.name}">
              {#each v.quickStripActions.slice(0, 3) as act (act.id)}
                <button type="button" class="rq-btn" class:primary={act.primary} onclick={(e) => act.onClick(e.currentTarget)}>
                  {act.label}
                </button>
              {/each}
            </div>
          {/if}
          {#if showMap && showInlineMapToggle}
            <div class="inline-map-wrap">
              {#if canShowFloorplan}
                <div class="map-mode-switch" role="group" aria-label="Map view mode">
                  <button
                    type="button"
                    class="map-mode-btn"
                    class:active={activeMapView === 'interior'}
                    aria-pressed={activeMapView === 'interior'}
                    onclick={() => (mapMode = 'interior')}
                  >
                    Floorplan
                  </button>
                  <button
                    type="button"
                    class="map-mode-btn"
                    class:active={activeMapView === 'town'}
                    aria-pressed={activeMapView === 'town'}
                    onclick={() => (mapMode = 'town')}
                  >
                    Town Map
                  </button>
                </div>
              {/if}
              {#if activeMapView === 'interior' && v.floorplan && v.activeRoom}
                <InteriorMap
                  place={v.place}
                  layout={v.floorplan}
                  activeRoomId={v.activeRoom.id}
                  activeSpot={v.activeSpot}
                  npcs={v.mapNpcs}
                  placedFurniture={v.placedFurniture}
                  spotActions={v.mapSpotActions}
                  dirtyDishes={v.dirtyDishes}
                  onSelectSpot={switchSpot}
                  onSelectNpc={walkAndInspectNpc}
                  onFrontDoor={stepOutside}
                />
              {:else}
                <ExteriorMap {view} onOpenGo={(el) => ui.open('act', el, { path: ['Go'] })} />
              {/if}
            </div>
          {/if}
        {:else if showInlineMapToggle}
          <nav class="room-bar" aria-label="Area map">
            <span class="map-mode-title">Outdoors · {v.district ?? v.place.name}</span>
            <button type="button" class="room-pill map-pill" class:active={showMap} aria-expanded={showMap} onclick={() => (showMap = !showMap)}>
              {showMap ? 'Hide Map' : 'Town Map'}
            </button>
          </nav>
          {#if showMap}
            <div class="inline-map-wrap">
              <ExteriorMap {view} onOpenGo={(el) => ui.open('act', el, { path: ['Go'] })} />
            </div>
          {/if}
        {/if}
        {#if picMsg}<p class="pic-msg" role="alert">{picMsg}</p>{/if}

        {#each v.sceneActions as panel (panel.id)}<details class="local-games">
            <summary>{panel.title}</summary><SlotPanel {panel} showTitle={false} />
          </details>{/each}
        {#if activities.length}
          <div class="activity-strip"><ActivityChoices choices={activities} place={v.place.name} /></div>
        {/if}
        {#if v.quickStripActions.length > 0 && (v.rooms.length <= 1 || showMap)}
          <div class="room-quick-strip text-inline-choices" role="group" aria-label="Scene choices" data-testid="text-inline-choices">
            {#each v.quickStripActions.slice(0, 4) as act (act.id)}
              <button type="button" class="rq-btn" class:primary={act.primary} onclick={(e) => act.onClick(e.currentTarget)}>
                {act.label}
              </button>
            {/each}
          </div>
        {/if}
        <div class="story" bind:this={feedEl}>
          {#if v.ambience}<p class="ambience">{v.ambience}</p>{/if}
          {#if previously.length}
            <section class="previously" aria-label="Previously">
              {#each previously as p (p.id)}
                <SlotPanel panel={p} heading="h2" />
              {/each}
              <button class="carry-on" onclick={() => (session.welcomeBack = false)}>Carry on</button>
            </section>
          {/if}
          <ol class="feed" aria-live="polite" aria-label="What happened">
            {#each v.entries as e, i (e.seq)}
              {#if i === 0 || v.entries[i - 1]!.day !== e.day}
                <li class="daybreak" aria-hidden={i === 0 ? 'true' : undefined}>{dayName(e.day)}</li>
              {/if}
              <li class="entry {e.kind}">
                {#if e.kind === 'choice'}
                  <time>{fmtClock(e.t)}</time> <span>{e.text}</span>
                {:else}
                  {e.text}
                {/if}
              </li>
            {/each}
          </ol>
        </div>
      {/if}

      {#if ui.worldViewMode !== 'text'}
        <div
          class="visual-mode-utilities"
          class:vn-pos={ui.worldViewMode === 'vn'}
          role="toolbar"
          aria-label="World utilities"
          data-testid="visual-mode-utilities"
        >
          <button type="button" class="vm-btn" onclick={(e) => ui.open('act', e.currentTarget)} title="All actions (F)">Actions</button>
          <button type="button" class="vm-btn" onclick={(e) => ui.open('act', e.currentTarget, { path: ['Go'] })} title="Travel elsewhere">Go</button>
          <button
            type="button"
            class="vm-btn"
            class:active={ui.stageDrawer === 'map'}
            aria-pressed={ui.stageDrawer === 'map'}
            onclick={() => ui.toggleStageDrawer('map')}
          >
            Map
          </button>
          <button
            type="button"
            class="vm-btn"
            class:active={ui.stageDrawer === 'story'}
            aria-pressed={ui.stageDrawer === 'story'}
            onclick={() => ui.toggleStageDrawer('story')}
          >
            Log
          </button>
          {#if isWalkableWorldMode(ui.worldViewMode)}
            <button
              type="button"
              class="vm-btn"
              class:active={ui.chatOpen || !!talkPanel}
              aria-pressed={ui.chatOpen || !!talkPanel}
              title="Talk with people here (T)"
              onclick={() => (ui.chatOpen = !ui.chatOpen)}
            >
              Chat
            </button>
          {/if}
          {#if v.arrange && v.pickups.length > 0}
            <button type="button" class="vm-btn badge-btn" bind:this={garmentButton} aria-haspopup="dialog" onclick={() => (arranging = true)}>
              Room garments · {v.pickups.length}
            </button>
          {/if}
        </div>

        {#if isWalkableWorldMode(ui.worldViewMode) && !ui.stageInWorld}
          <WorldChat people={v.peopleInRoom} talk={talkPanel} {modalOpen} onApproach={stepToNpc} />
        {/if}

        {#if ui.stageDrawer}
          <aside class="stage-drawer" aria-label={ui.stageDrawer === 'map' ? 'World map drawer' : 'Story log drawer'} data-testid="stage-drawer">
            <header class="stage-drawer-head">
              <div class="stage-drawer-tabs" role="tablist" aria-label="Drawer view">
                <button
                  type="button"
                  role="tab"
                  class:active={ui.stageDrawer === 'story'}
                  aria-selected={ui.stageDrawer === 'story'}
                  onclick={() => (ui.stageDrawer = 'story')}
                >
                  Log
                </button>
                <button
                  type="button"
                  role="tab"
                  class:active={ui.stageDrawer === 'map'}
                  aria-selected={ui.stageDrawer === 'map'}
                  onclick={() => (ui.stageDrawer = 'map')}
                >
                  Map
                </button>
              </div>
              <button type="button" class="stage-drawer-close" aria-label="Close drawer" onclick={() => ui.closeStageDrawer()}>×</button>
            </header>
            <div class="stage-drawer-body">
              {#if ui.stageDrawer === 'map'}
                {#if canShowFloorplan}
                  <div class="map-mode-switch" role="group" aria-label="Map view mode">
                    <button
                      type="button"
                      class="map-mode-btn"
                      class:active={activeMapView === 'interior'}
                      aria-pressed={activeMapView === 'interior'}
                      onclick={() => (mapMode = 'interior')}
                    >
                      Floorplan
                    </button>
                    <button
                      type="button"
                      class="map-mode-btn"
                      class:active={activeMapView === 'town'}
                      aria-pressed={activeMapView === 'town'}
                      onclick={() => (mapMode = 'town')}
                    >
                      Town Map
                    </button>
                  </div>
                {/if}
                {#if activeMapView === 'interior' && v.floorplan && v.activeRoom}
                  <InteriorMap
                    place={v.place}
                    layout={v.floorplan}
                    activeRoomId={v.activeRoom.id}
                    activeSpot={v.activeSpot}
                    npcs={v.mapNpcs}
                    placedFurniture={v.placedFurniture}
                    spotActions={v.mapSpotActions}
                    dirtyDishes={v.dirtyDishes}
                    onSelectSpot={switchSpot}
                    onSelectNpc={walkAndInspectNpc}
                    onFrontDoor={stepOutside}
                  />
                {:else}
                  <ExteriorMap {view} compact onOpenGo={(el) => ui.open('act', el, { path: ['Go'] })} />
                {/if}
              {:else}
                <div class="drawer-actions">
                  <button
                    type="button"
                    class="vm-btn"
                    onclick={() =>
                      session.game &&
                      (activeCutscene = { ...buildAdaptiveLiveCutscene(session.game), ...(v.backdrop?.url ? { backdropUrl: v.backdrop.url } : {}) })}
                  >
                    🎬 Cutscene
                  </button>
                  <button type="button" class="vm-btn" onclick={() => ui.openHub('settings', 'pictures')}>🎨 Art</button>
                </div>
                {#if v.ambience}<p class="ambience">{v.ambience}</p>{/if}
                {#if previously.length}
                  <section class="previously" aria-label="Previously">
                    {#each previously as p (p.id)}
                      <SlotPanel panel={p} heading="h2" />
                    {/each}
                    <button class="carry-on" onclick={() => (session.welcomeBack = false)}>Carry on</button>
                  </section>
                {/if}
                {#each v.sceneActions as panel (panel.id)}
                  <details class="local-games"><summary>{panel.title}</summary><SlotPanel {panel} showTitle={false} /></details>
                {/each}
                {#if activities.length}
                  <div class="activity-strip"><ActivityChoices choices={activities} place={v.place.name} /></div>
                {/if}
                <ol class="feed drawer-feed" aria-live="polite" aria-label="What happened">
                  {#each v.entries as e, i (e.seq)}
                    {#if i === 0 || v.entries[i - 1]!.day !== e.day}
                      <li class="daybreak" aria-hidden={i === 0 ? 'true' : undefined}>{dayName(e.day)}</li>
                    {/if}
                    <li class="entry {e.kind}">
                      {#if e.kind === 'choice'}
                        <time>{fmtClock(e.t)}</time> <span>{e.text}</span>
                      {:else}
                        {e.text}
                      {/if}
                    </li>
                  {/each}
                </ol>
              {/if}
            </div>
          </aside>
        {/if}
      {/if}
    </div>
  {/snippet}
</Workspace>

<!-- Workspace remounts the scene at layout breakpoints. Keep open previews,
     WebGL canvases and keyboard focus alive across that change. -->
{#if activeCutscene}
  <CutscenePlayerModal initialPlan={activeCutscene} onClose={() => (activeCutscene = null)} />
{/if}
{#if arranging && v.arrange}
  {#key v.place.id}
    <GarmentRoom place={v.place} layout={v.floorplan} room={v.activeRoom} furniture={v.placedFurniture} onclose={closeGarments} />
  {/key}
{/if}

<style>
  .scene {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .scene.visual-mode {
    position: relative;
    overflow: hidden;
  }
  .visual-mode-utilities {
    position: absolute;
    bottom: 0.65rem;
    right: 0.65rem;
    z-index: var(--z-float);
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.28rem;
    pointer-events: auto;
    max-width: calc(100% - 6rem);
  }
  .visual-mode-utilities.vn-pos {
    bottom: auto;
    top: 2.6rem;
    right: 0.5rem;
  }
  @media (max-width: 640px) {
    .visual-mode-utilities {
      bottom: 0.5rem;
      right: 0.5rem;
      max-width: calc(100% - 6rem);
    }
    .visual-mode-utilities.vn-pos {
      bottom: auto;
      top: 5.7rem;
      right: 0.45rem;
      max-width: none;
    }
  }
  .vm-btn {
    min-height: 32px;
    padding: 0.22rem 0.58rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: color-mix(in srgb, var(--sunken) 88%, transparent);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
    backdrop-filter: blur(6px);
  }
  @media (pointer: coarse) {
    .vm-btn {
      min-height: 44px;
      min-width: 44px;
    }
  }
  .vm-btn:hover {
    border-color: var(--sodium);
  }
  .vm-btn.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .vm-btn.badge-btn {
    border-color: var(--sodium);
  }
  .stage-drawer {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(23rem, 92vw);
    z-index: var(--z-pop);
    display: flex;
    flex-direction: column;
    background: var(--asphalt);
    border-left: 1px solid var(--line);
    box-shadow: -8px 0 24px rgba(0, 0, 0, 0.35);
  }
  .stage-drawer-head {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.45rem 0.6rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
  }
  .stage-drawer-tabs {
    display: flex;
    gap: 0.3rem;
  }
  .stage-drawer-tabs button {
    min-height: 32px;
    padding: 0.18rem 0.65rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .stage-drawer-tabs button.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .stage-drawer-close {
    width: 32px;
    height: 32px;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: 1.05rem;
    cursor: pointer;
  }
  .stage-drawer-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0.6rem 0.7rem 3.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .drawer-actions {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
  }
  .drawer-feed {
    padding: 0;
  }
  @media (min-width: 861px) {
    .scene:not(.visual-mode) {
      overflow-y: auto;
    }
    .scene .backdrop {
      height: clamp(12rem, 30vh, 19.5rem);
    }
    .scene .backdrop.withMap {
      height: clamp(7.5rem, 16vh, 11rem);
    }
    .story {
      width: 100%;
      max-width: 54rem;
      min-height: 11rem;
    }
  }
  /* ---- the place's picture (T-806), with its name on it ---- */
  .backdrop-shell {
    position: relative;
    flex: none;
    z-index: var(--z-sticky);
  }
  .cg-badge {
    display: inline-flex;
    align-items: center;
    padding: 0.14rem 0.42rem;
    border-radius: 6px;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.06em;
  }
  .cg-play-btn {
    border-color: color-mix(in srgb, var(--sodium) 65%, transparent);
    background: color-mix(in srgb, var(--sunken) 88%, transparent);
    font-weight: 700;
  }
  .hero-cast-strip {
    position: absolute;
    right: 0.6rem;
    bottom: 0.55rem;
    z-index: 3;
    display: flex;
    flex-wrap: nowrap;
    gap: 0.3rem;
    max-width: 55%;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .hero-cast-strip::-webkit-scrollbar {
    display: none;
  }
  .hero-cast-chip {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    padding: 0.16rem 0.5rem 0.16rem 0.18rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.25);
    background: color-mix(in srgb, var(--sunken) 88%, transparent);
    color: var(--paper);
    font-size: 0.7rem;
    font-weight: 650;
    cursor: pointer;
    backdrop-filter: blur(6px);
  }
  .hero-cast-chip:hover {
    border-color: var(--sodium);
  }
  .hero-cast-chip img,
  .hero-cast-init {
    flex: none;
    width: 22px;
    height: 22px;
    border-radius: 999px;
    object-fit: cover;
    display: inline-grid;
    place-items: center;
    background: color-mix(in srgb, var(--sodium) 25%, var(--raised));
    color: #fde68a;
    font-size: 0.64rem;
    font-weight: 800;
  }
  @media (max-width: 640px) {
    .hero-cast-strip {
      max-width: 52%;
    }
    .hero-cast-name {
      display: none;
    }
    .hero-cast-chip {
      min-width: 28px;
      min-height: 28px;
      justify-content: center;
      padding: 0.14rem;
    }
  }
  .backdrop {
    position: relative;
    margin: 0;
    height: 13rem;
    flex: none;
    overflow: hidden;
    background: linear-gradient(180deg, var(--sky-top), var(--sky-horizon));
  }
  .backdrop img,
  .placeholder {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .backdrop img.dim {
    filter: brightness(0.58) saturate(0.78);
  }
  .moment-art {
    position: absolute;
    inset: 0.4rem 10% 24% 30%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    pointer-events: none;
  }
  .moment-art .cast,
  .moment-art .prop {
    position: static;
    width: auto;
    max-width: 50%;
    height: 100%;
    object-fit: contain;
  }
  .moment-art .cast {
    aspect-ratio: 1;
    object-fit: cover;
    border-radius: 50%;
    border: 3px solid var(--paper);
    box-shadow: 0 3px 10px rgb(0 0 0 / 0.5);
  }
  .cast-word {
    background: var(--asphalt);
    color: var(--paper);
    padding: 0.45rem;
    border-radius: 0.5rem;
  }

  .overlay {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 2.5rem 1.5rem 0.75rem;
    background: linear-gradient(180deg, transparent, rgb(15 17 22 / 0.8));
  }
  h1 {
    margin: 0;
    line-height: 1.1;
  }
  .place-name {
    font-family: var(--story);
    font-weight: 600;
    font-size: 1.9rem;
    line-height: 1.1;
    letter-spacing: -0.01em;
    color: var(--paper);
    background: none;
    border: 0;
    padding: 0;
    text-align: left;
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, var(--paper) 38%, transparent);
    text-underline-offset: 6px;
    text-decoration-thickness: 2px;
  }
  .scene-link {
    border: 0;
    background: transparent;
    color: var(--paper);
    text-decoration: underline;
    text-underline-offset: 0.2em;
    padding: 0.25rem 0.4rem;
  }
  .place-name:hover,
  .place-name[aria-expanded='true'] {
    text-decoration-color: var(--sodium);
  }
  .where {
    margin: 0.2rem 0 0;
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .closed {
    color: var(--warn);
  }
  .backdrop figcaption {
    position: absolute;
    right: 0.75rem;
    bottom: 0.6rem;
    padding: 0.2rem 0.55rem;
    border-radius: var(--r-sm);
    background: rgb(15 17 22 / 0.7);
    color: var(--paper);
    font-size: var(--t-xs);
  }
  .backdrop-tools {
    position: absolute;
    top: 0.6rem;
    right: 0.6rem;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    z-index: 2;
  }
  .mobile-scene-trigger {
    display: none;
  }
  .art-shortcut,
  .pic-button {
    padding: 0.3rem 0.65rem;
    min-height: 2rem;
    border: 1px solid color-mix(in srgb, var(--paper) 25%, transparent);
    border-radius: var(--r-sm);
    background: rgb(15 17 22 / 0.72);
    color: var(--paper);
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .art-shortcut:hover,
  .pic-button:hover {
    border-color: var(--sodium);
  }
  .pic-menu {
    position: absolute;
    top: 2.8rem;
    right: 0.6rem;
    z-index: var(--z-pop);
    min-width: 15rem;
    max-width: calc(100% - 1.2rem);
    max-height: min(65dvh, 22rem);
    overflow-y: auto;
    margin: 0;
    padding: 0.3rem;
    list-style: none;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    box-shadow: var(--shadow-modal);
  }
  .pic-menu button {
    width: 100%;
    text-align: left;
    background: none;
    border: 0;
    border-radius: var(--r-sm);
    padding: 0.5rem 0.65rem;
    font-size: var(--t-sm);
  }
  .pic-menu button:hover,
  .pic-menu button:focus-visible {
    background: var(--sodium-dim);
  }
  .pic-msg {
    margin: 0;
    padding: 0.4rem 1.5rem;
    color: var(--bad);
    font-size: var(--t-sm);
  }
  /* ---- faces ---- */
  .people {
    flex: none;
    padding: 0.55rem 0.75rem;
  }
  .people ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .people-groups {
    display: grid;
    gap: 0.45rem;
  }
  .people-group {
    display: grid;
    gap: 0.25rem;
  }
  .people-kicker {
    font-size: 0.66rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--sodium);
  }
  .people-kicker.elsewhere {
    color: var(--muted);
  }
  .nobody {
    margin: 0;
    color: var(--faint);
    font-size: var(--t-sm);
    line-height: 2.75rem;
  }
  .avatar {
    flex: none;
    width: 2.1rem;
    height: 2.1rem;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: var(--t-xs);
    font-weight: 700;
    background-color: var(--line);
    background-image:
      radial-gradient(circle at 50% 38%, var(--muted) 0 22%, transparent 23%),
      radial-gradient(ellipse at 50% 100%, var(--muted) 0 42%, transparent 43%);
    color: var(--asphalt);
  }
  img.avatar {
    object-fit: cover;
  }
  .avatar.known {
    background: var(--paper);
  }
  .local-games {
    margin: 0.25rem 0.6rem;
    max-height: 42dvh;
    overflow: auto;
    flex-shrink: 0;
  }
  .local-games summary {
    cursor: pointer;
    min-height: 2.5rem;
    align-content: center;
    font-weight: 650;
  }
  .activity-strip {
    flex: none;
    order: 1;
    padding: 0.35rem 1rem;
    border-bottom: 1px solid var(--line);
  }
  .scene > .story {
    order: 2;
  }
  @media (max-width: 860px) and (orientation: portrait) {
    figure.backdrop.hasActivities {
      height: 6.5rem;
    }
  }
  /* ---- the story ---- */
  .story {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 1rem 1.5rem 1.5rem;
  }
  .ambience {
    max-width: 44rem;
    margin: 0 0 0.75rem;
    font-family: var(--story);
    font-style: italic;
    color: var(--muted);
    line-height: 1.55;
  }
  .previously {
    max-width: 44rem;
    border: 1px solid var(--line);
    border-left: 3px solid var(--sodium);
    border-radius: var(--r-md);
    background: var(--raised);
    padding: 0.8rem 1rem 0.7rem;
    margin: 0 0 1rem;
    font-family: var(--story);
    line-height: 1.55;
  }
  .carry-on {
    background: none;
    border: 1px solid var(--sodium);
    color: var(--sodium);
    border-radius: var(--r-sm);
    padding: 0.35rem 0.9rem;
    font-size: var(--t-sm);
    font-family: var(--ui);
  }
  .feed {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .daybreak {
    margin: 1.25rem 0 0.75rem;
    color: var(--faint);
    font-size: var(--t-xs);
    font-weight: 700;
  }
  .daybreak:first-child {
    margin-top: 0;
  }
  .entry {
    max-width: 44rem;
    margin: 0 0 0.6rem;
    font-family: var(--story);
    font-size: var(--t-md);
    line-height: 1.6;
    color: color-mix(in srgb, var(--paper) 86%, var(--muted));
  }
  .entry.choice {
    font-family: var(--ui);
    font-size: var(--t-sm);
    color: var(--sodium);
    margin-top: 1rem;
  }
  .entry.choice time {
    color: var(--faint);
    font-variant-numeric: tabular-nums;
    margin-right: 0.35rem;
  }
  .entry.info {
    font-family: var(--ui);
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .entry.good,
  .entry.warn,
  .entry.bad {
    padding-left: 0.8rem;
    border-left: 3px solid var(--good);
  }
  .entry.warn {
    border-left-color: var(--warn);
  }
  .entry.bad {
    border-left-color: var(--bad);
  }
  .entry:last-child:not(.choice) {
    color: var(--paper);
  }
  @media (max-width: 860px) {
    .scene {
      overflow-y: auto;
    }
    .desktop-tool {
      display: none;
    }
    .mobile-scene-trigger {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 2.25rem;
      min-height: 2.25rem;
      padding: 0.2rem 0.5rem;
    }
    .backdrop-tools .art-shortcut {
      min-height: 2.25rem;
      padding: 0.2rem 0.5rem;
    }
    .story {
      min-height: 6rem;
    }
    .backdrop {
      height: 7.5rem;
    }
    .overlay {
      padding: 1.55rem 1rem 0.65rem;
      background: linear-gradient(180deg, transparent 0%, rgb(15 17 22 / 0.58) 55%, rgb(15 17 22 / 0.86) 100%);
    }
    .place-name {
      font-size: 1.5rem;
      min-height: 36px;
      display: inline-flex;
      align-items: center;
      text-shadow: 0 2px 10px rgb(0 0 0 / 0.55);
    }
    .people {
      padding: 0.6rem 1rem;
    }
    .people li {
      flex: none;
    }
    .people ul {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .people ul::-webkit-scrollbar {
      display: none;
    }
    .story {
      padding: 0.85rem 1rem 1.25rem;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior-y: contain;
    }
  }
  @media (max-width: 420px) {
    .people {
      padding-inline: 0.5rem;
    }
    .people ul {
      gap: 0.25rem;
    }
  }
  @media (max-height: 500px) and (orientation: landscape) {
    .scene {
      overflow-y: auto;
    }
    .backdrop {
      height: 5.5rem;
    }
    .people {
      padding-block: 0.25rem;
    }
    .story {
      min-height: 7rem;
    }
  }
  .room-tag {
    font-size: 0.62em;
    font-weight: 600;
    color: var(--sodium);
    margin-left: 0.35rem;
    vertical-align: middle;
  }
  .side-map-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .map-mode-title {
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--muted);
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }
  .map-mode-switch {
    display: inline-flex;
    gap: 0.25rem;
  }
  .map-mode-btn {
    min-height: 1.85rem;
    padding: 0.14rem 0.62rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }
  .map-mode-btn.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .inline-map-wrap {
    padding: 0.45rem 0.7rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
    display: grid;
    gap: 0.4rem;
  }
  .room-bar {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.36rem 0.7rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
  }
  .room-pills {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    align-items: center;
    gap: 0.32rem;
    padding-right: 1rem;
    -webkit-mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 16px), transparent);
    mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 16px), transparent);
  }
  .room-pills::-webkit-scrollbar {
    display: none;
  }
  .room-pill {
    flex: none;
    white-space: nowrap;
    min-height: 36px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: 999px;
    padding: 0.2rem 0.66rem;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
    transition:
      border-color 0.12s ease,
      background 0.12s ease;
  }
  .room-pill:hover {
    border-color: var(--sodium);
  }
  .room-pill.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .room-pill.map-pill {
    flex: none;
    border-color: color-mix(in srgb, var(--sodium) 40%, var(--line));
  }
  .room-quick-strip {
    flex: none;
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    align-items: center;
    gap: 0.35rem;
    padding: 0.28rem 0.7rem;
    background: color-mix(in srgb, var(--raised) 70%, var(--sunken));
    border-bottom: 1px solid var(--line);
  }
  .room-quick-strip::-webkit-scrollbar {
    display: none;
  }
  .rq-btn {
    flex: none;
    white-space: nowrap;
    min-height: 36px;
    padding: 0.2rem 0.66rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .rq-btn:hover {
    border-color: var(--sodium);
  }
  .rq-btn.primary {
    border-color: color-mix(in srgb, var(--sodium) 65%, var(--line));
    background: color-mix(in srgb, var(--sodium) 16%, var(--raised));
    color: var(--paper);
  }
  .room-pill.art-pill {
    border-style: dashed;
    color: var(--ink-dim);
  }
  .room-pill.art-pill:hover {
    color: var(--paper);
    border-style: solid;
  }
</style>
