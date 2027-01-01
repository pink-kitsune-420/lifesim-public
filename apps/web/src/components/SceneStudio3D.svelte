<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { designSize, furnitureBookOf, resolveArtStyle, roomStartersOf, type RoomTemplate } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import { BODY_ANIMATION_CATALOG } from '../lib/rig3d/animation-catalog';
  import { rig3DAnimationHooksOf } from '../lib/rig3d/mod-hooks';
  import { CREATOR_ASSET_CATALOG } from '../lib/export/asset-catalog-exporter';
  import { customAssetOverrides } from '../lib/export/asset-importer';
  import { creatorLibrary, type CreatorAssetRecord, type CreatorPropPayload } from '../lib/creator/creator-library';
  import { designOfRecord } from '../lib/creator/furniture-edit';
  import { roomOfRecord } from '../lib/creator/room-files';
  import { triggerBlobDownload, slugifyExportName } from '../lib/export/scene-exporter';
  import type { ExportRequest } from '../lib/export/export-choices.svelte';
  import ExportPanel, { type ExportedFile } from './export/ExportPanel.svelte';
  import { Scene3DEngine } from '../lib/scene3d/scene3d-engine';
  import {
    canUseWearMode,
    listLocationsForWorld,
    listNpcsForWorld,
    listStudioWorldPacks,
    resolveStudioWorldGame,
    takeProp,
  } from '../lib/scene3d/scene3d-bridge';
  import {
    SCENE3D_SHADER_OPTIONS,
    SCENE3D_TIME_PRESETS,
    SCENE3D_WEATHER_OPTIONS,
    computeShotPreset,
    parseScene3DProject,
    freeSpot,
    propSpots,
    sampleActorTrack,
    sampleCameraTrack,
    serializeScene3DProject,
    type FurnitureHotspot,
    type Scene3DEasing,
    type Scene3DProject,
    type Scene3DShotPreset,
    type Scene3DWear,
  } from '../lib/scene3d/scene3d-types';

  let {
    project = $bindable(),
    onSnapBackdrop,
    onSwitch2D,
  }: {
    project: Scene3DProject;
    onSnapBackdrop?: (dataUrl: string, label: string) => void;
    onSwitch2D?: () => void;
  } = $props();

  let canvasEl: HTMLCanvasElement | undefined = $state();
  let engine: Scene3DEngine | null = null;
  let frame = $state(0);
  let playing = $state(false);
  let loop = $state(true);
  let tab = $state<'cast' | 'camera' | 'props' | 'look' | 'export'>('cast');
  let selectedActorId = $state('');
  let selectedPropId = $state('');
  let hotspots = $state<FurnitureHotspot[]>([]);
  let propSearch = $state('');
  let npcPickId = $state('');
  let libRev = $state(0);
  const unsubLib = creatorLibrary.subscribe(() => (libRev += 1));
  onDestroy(() => unsubLib());
  const libraryProps = $derived.by(() => {
    void libRev;
    return creatorLibrary.enabledProps();
  });
  let status = $state('');
  let busy = $state(false);
  let abortCtrl: AbortController | null = null;
  let importFileEl: HTMLInputElement | undefined = $state();
  let rafId = 0;
  let lastTs = 0;

  const packs = $derived(listStudioWorldPacks(session.game));
  const worldGame = $derived(resolveStudioWorldGame(project.location.packId, session.game));
  const locations = $derived(listLocationsForWorld(worldGame, project.location.packId));
  const npcs = $derived(listNpcsForWorld(worldGame));
  const activeLocKey = $derived(
    project.location.mode === 'interior' && project.location.roomId
      ? `in:${project.location.placeId}:${project.location.roomId}`
      : `ex:${project.location.placeId}`,
  );
  const activeActor = $derived(project.actors.find((a) => a.id === selectedActorId) ?? project.actors[0] ?? null);
  const activeProp = $derived(project.props.find((p) => p.id === selectedPropId) ?? project.props[0] ?? null);
  const activeActorSample = $derived(activeActor ? sampleActorTrack(activeActor, frame) : null);
  const filteredCatalog = $derived(
    CREATOR_ASSET_CATALOG.filter((e) => {
      const q = propSearch.trim().toLowerCase();
      return !q || e.label.toLowerCase().includes(q) || e.category.toLowerCase().includes(q) || e.kind.toLowerCase().includes(q);
    }).slice(0, 36),
  );
  const customSlots = $derived(customAssetOverrides.list?.() ?? []);
  const modClips = $derived(
    activeActor
      ? rig3DAnimationHooksOf({
          actorAge: activeActor.palette.age ?? 0,
          includeAdult: canUseWearMode(activeActor.palette, activeActor.wear) && activeActor.wear === 'uncensored',
        })
      : [],
  );

  const EXPRESSIONS = ['neutral', 'happy', 'sad', 'surprised', 'angry', 'shy'] as const;

  function ensureSelection() {
    if (!selectedActorId && project.actors[0]) selectedActorId = project.actors[0].id;
    engine?.setSelection(selectedActorId ? { kind: 'actor', id: selectedActorId } : null);
  }

  function formatTime(mins: number): string {
    const m = ((Math.round(mins) % 1440) + 1440) % 1440;
    const h = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, '0');
    const h12 = h % 12 || 12;
    return `${h12}:${mm} ${h >= 12 ? 'PM' : 'AM'}`;
  }

  function refreshSceneLocation() {
    if (!engine || !worldGame) return;
    if (locations.length > 0 && !locations.some((l) => l.key === activeLocKey)) {
      const first = locations[0]!;
      project.location = {
        packId: project.location.packId,
        placeId: first.placeId,
        roomId: first.roomId,
        mode: first.mode,
        worldX: first.worldX,
        worldZ: first.worldZ,
        label: first.label,
      };
    }
    try {
      hotspots = engine.loadLocation(project.location, worldGame, {
        minute: project.atmosphere.timeMinutes,
        mpConnected: false,
        ...(project.set ? { set: $state.snapshot(project.set) as RoomTemplate } : {}),
      });
      engine.applyAtmosphere(project.atmosphere);
      engine.syncActors(project.actors, currentArtStyle(), false);
      engine.syncProps(project.props, false);
      ensureSelection();
      status = `Loaded ${project.location.label}${hotspots.length ? ` · ${hotspots.length} furniture spots` : ''}`;
    } catch (e) {
      status = `Location load failed: ${String(e)}`;
    }
  }

  function onPackChange(packId: string) {
    const nextGame = resolveStudioWorldGame(packId, session.game);
    const nextLocs = listLocationsForWorld(nextGame, packId);
    const first = nextLocs[0];
    if (!first) return;
    project.location = {
      packId,
      placeId: first.placeId,
      roomId: first.roomId,
      mode: first.mode,
      worldX: first.worldX,
      worldZ: first.worldZ,
      label: first.label,
    };
    engine?.releaseCameraToTrack();
    refreshSceneLocation();
  }

  function onLocationChange(key: string) {
    const found = locations.find((l) => l.key === key);
    if (!found) return;
    project.location = {
      packId: project.location.packId,
      placeId: found.placeId,
      roomId: found.roomId,
      mode: found.mode,
      worldX: found.worldX,
      worldZ: found.worldZ,
      label: found.label,
    };
    for (const actor of project.actors) {
      for (const k of actor.keys) {
        if (k.anchorId) {
          k.anchorId = null;
          k.y = 0;
          if (k.clip === 'seated' || k.clip === 'lying') k.clip = 'idle';
        }
      }
    }
    engine?.releaseCameraToTrack();
    refreshSceneLocation();
  }

  function upsertActorKey(
    patch: Partial<{
      x: number;
      y: number;
      z: number;
      yawDeg: number;
      clip: string;
      expression: string;
      anchorId: string | null;
      seatM: number | undefined;
      easing: Scene3DEasing;
    }>,
  ) {
    if (!activeActor) return;
    const sampled = sampleActorTrack(activeActor, frame);
    const existing = activeActor.keys.find((k) => k.frame === frame);
    if (existing) {
      Object.assign(existing, patch);
    } else {
      activeActor.keys.push({
        frame,
        x: patch.x ?? sampled.x,
        y: patch.y ?? sampled.y,
        z: patch.z ?? sampled.z,
        yawDeg: patch.yawDeg ?? sampled.yawDeg,
        clip: patch.clip ?? sampled.clip,
        expression: patch.expression ?? sampled.expression,
        anchorId: patch.anchorId !== undefined ? patch.anchorId : sampled.anchorId,
        seatM: 'seatM' in patch ? patch.seatM : sampled.seatM,
        easing: patch.easing ?? 'smooth',
      });
      activeActor.keys.sort((a, b) => a.frame - b.frame);
    }
  }

  function snapToHotspot(spot: FurnitureHotspot) {
    if (!activeActor) return;
    upsertActorKey({ x: spot.x, y: spot.y, z: spot.z, yawDeg: spot.yawDeg, clip: spot.suggestedClip, anchorId: spot.id, seatM: spot.seatM });
    status = `Snapped ${activeActor.name} to ${spot.label}`;
  }

  function deleteActorKey() {
    if (!activeActor || activeActor.keys.length <= 1) return;
    const idx = activeActor.keys.findIndex((k) => k.frame === frame);
    if (idx >= 0) activeActor.keys.splice(idx, 1);
  }

  function addActorFromNpc() {
    if (project.actors.length >= 4) {
      status = 'Up to 4 actors per 3D scene.';
      return;
    }
    const npc = npcs.find((n) => n.id === npcPickId) ?? npcs[0];
    if (!npc) return;
    const id = `actor-${Date.now().toString(36)}`;
    const xOff = (project.actors.length - 1) * 0.9;
    project.actors.push({
      id,
      name: npc.name,
      species: npc.species,
      palette: { ...npc.palette, dressState: 'clothed' },
      wear: 'clothed',
      customSlotKey: null,
      keys: [{ frame: 0, x: Math.round(xOff * 100) / 100, y: 0, z: 0.2, yawDeg: 0, clip: 'idle', expression: 'happy', easing: 'smooth' }],
    });
    selectedActorId = id;
    engine?.setSelection({ kind: 'actor', id });
    status = `Added ${npc.name} to scene.`;
  }

  function removeActor(id: string) {
    if (project.actors.length <= 1) return;
    project.actors = project.actors.filter((a) => a.id !== id);
    selectedActorId = project.actors[0]?.id ?? '';
  }

  function applyShotPreset(preset: Scene3DShotPreset) {
    const samples = project.actors.map((a) => sampleActorTrack(a, frame));
    const ordered = activeActor
      ? [sampleActorTrack(activeActor, frame), ...samples.filter((s, i) => project.actors[i]?.id !== activeActor.id)]
      : samples;
    const shot = computeShotPreset(preset, ordered);
    engine?.setCameraView(shot.pos, shot.target, shot.fov);
    keyCameraNow('smooth');
    status = `Framed ${preset} shot & keyed frame ${frame + 1}`;
  }

  function keyCameraNow(transition: Scene3DEasing = 'smooth') {
    const snap = engine ? engine.getCameraSnapshot() : sampleCameraTrack(project.cameraKeys, frame);
    const existing = project.cameraKeys.find((k) => k.frame === frame);
    if (existing) {
      existing.pos = snap.pos;
      existing.target = snap.target;
      existing.fov = snap.fov;
      existing.transition = transition;
    } else {
      project.cameraKeys.push({ frame, pos: snap.pos, target: snap.target, fov: snap.fov, transition });
      project.cameraKeys.sort((a, b) => a.frame - b.frame);
    }
    status = `Camera keyed at frame ${frame + 1}`;
  }

  const spots = $derived([...hotspots, ...propSpots(project.props, worldGame ? furnitureBookOf(worldGame.content) : undefined)]);

  /** Something from My Library, on clear floor. Furniture comes with its parts, so that it can be sat on. */
  function dropLibraryProp(lp: CreatorAssetRecord) {
    const payload = lp.payload as Partial<CreatorPropPayload>;
    const design = designOfRecord(lp, worldGame ? furnitureBookOf(worldGame.content) : undefined);
    const id = `prop-${Date.now().toString(36)}`;
    const size = design ? designSize(design) : { w: 0.9, d: 0.9 };
    const at = freeSpot(project, size.w, size.d);
    project.props.push({
      id,
      label: lp.name,
      ...(design ? { design } : { catalogId: payload.baseCatalogId, customSlotKey: lp.customSlotKey ?? payload.customSlotKey }),
      x: at.x,
      y: 0,
      z: at.z,
      yawDeg: 0,
      scale: design ? 1 : (payload.scale ?? 1),
    });
    selectedPropId = id;
    status = `Placed "${lp.name}" from My Library`;
  }

  /** Rooms somebody kept, and the ready ones. */
  const sets = $derived.by(() => {
    void libRev;
    const book = worldGame ? furnitureBookOf(worldGame.content) : undefined;
    const mine = creatorLibrary.byKind('room').flatMap((r) => roomOfRecord(r, book) ?? []);
    const ready = worldGame ? roomStartersOf(worldGame.content) : [];
    return [...new Map([...mine, ...ready].map((t) => [t.id, t])).values()];
  });
  function useSet(id: string) {
    const t = sets.find((q) => q.id === id);
    if (t) project.set = structuredClone($state.snapshot(t) as RoomTemplate);
    else delete project.set;
    refreshSceneLocation();
    status = t ? `The room is furnished as “${t.name}”.` : 'The room is as it is in its world.';
  }

  function dropCatalogProp(catalogId: string) {
    const entry = CREATOR_ASSET_CATALOG.find((e) => e.id === catalogId);
    if (!entry) return;
    const id = `prop-${Date.now().toString(36)}`;
    project.props.push({ id, label: entry.label, catalogId: entry.id, x: 0.9, y: 0, z: 0.6, yawDeg: 0, scale: 1 });
    selectedPropId = id;
    engine?.setSelection({ kind: 'prop', id });
    status = `Dropped ${entry.label}`;
  }

  function snapTo2DBackdrop() {
    if (!engine || !onSnapBackdrop) return;
    const url = engine.capturePngDataUrl(true, true);
    onSnapBackdrop(url, project.location.label);
  }

  function saveProjectJson() {
    const blob = new Blob([serializeScene3DProject(project)], { type: 'application/json' });
    triggerBlobDownload(blob, `${slugifyExportName(project.name)}.lifesim-scene3d.json`);
    status = 'Saved .lifesim-scene3d.json';
  }

  async function loadProjectJson(file: File | undefined) {
    if (!file) return;
    try {
      const next = parseScene3DProject(await file.text());
      project = next;
      frame = 0;
      selectedActorId = next.actors[0]?.id ?? '';
      refreshSceneLocation();
      status = `Loaded ${next.name}`;
    } catch (e) {
      status = String(e);
    }
  }

  async function runExport(kind: 'png' | 'frames' | 'webm') {
    if (!engine) return;
    playing = false;
    busy = true;
    abortCtrl = new AbortController();
    const slug = slugifyExportName(project.name || project.location.label);
    try {
      if (kind === 'png') {
        const blob = await engine.capturePngBlob(true);
        triggerBlobDownload(blob, `${slug}.png`);
        status = `Saved ${slug}.png`;
      } else if (kind === 'frames') {
        status = 'Rendering PNG frames…';
        const blob = await engine.exportFramesZip(
          $state.snapshot(project),
          abortCtrl.signal,
          (n) => (status = `Rendering frame ${n}/${project.frames}`),
        );
        triggerBlobDownload(blob, `${slug}-frames.zip`);
        status = `Saved ${slug}-frames.zip`;
      } else {
        status = 'Recording WebM video…';
        const blob = await engine.recordWebm(
          $state.snapshot(project),
          abortCtrl.signal,
          (n) => (status = `Recording frame ${n}/${Math.min(project.frames, 180)}`),
        );
        triggerBlobDownload(blob, `${slug}.webm`);
        status = `Saved ${slug}.webm`;
      }
    } catch (e) {
      status = abortCtrl?.signal.aborted ? 'Export canceled.' : String(e);
    } finally {
      busy = false;
      abortCtrl = null;
    }
  }

  async function sceneFile({ format, options }: ExportRequest): Promise<ExportedFile> {
    if (!engine) throw new Error('The stage is still opening.');
    playing = false;
    return engine.export3DBundle($state.snapshot(project), format, options);
  }

  function resizeViewport() {
    if (!engine || !canvasEl) return;
    const rect = canvasEl.parentElement?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) engine.resize(rect.width, rect.height);
  }

  onMount(() => {
    if (!canvasEl) return;
    engine = new Scene3DEngine(canvasEl);
    resizeViewport();
    refreshSceneLocation();
    const offered = takeProp();
    if (offered)
      void creatorLibrary.hydrate().then(() => {
        const it = creatorLibrary.get(offered);
        if (it) dropLibraryProp(it);
        tab = 'props';
      });
    const ro = new ResizeObserver(() => resizeViewport());
    if (canvasEl.parentElement) ro.observe(canvasEl.parentElement);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      engine?.setKeyHeld(e.code, true);
    };
    const onKeyUp = (e: KeyboardEvent) => engine?.setKeyHeld(e.code, false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const tick = (ts: number) => {
      const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      if (playing) {
        const next = frame + dt * project.fps;
        if (next >= project.frames) {
          if (loop) frame = next % project.frames;
          else {
            frame = project.frames - 1;
            playing = false;
          }
        } else {
          frame = Math.floor(next);
        }
      }
      engine?.updateFrame(project, frame, dt, playing);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      abortCtrl?.abort();
      engine?.dispose();
      engine = null;
    };
  });

  $effect(() => {
    engine?.applyAtmosphere(project.atmosphere);
  });
  $effect(() => {
    engine?.syncActors(project.actors, resolveArtStyle(currentArtStyle().id), false);
  });
  $effect(() => {
    engine?.syncProps(project.props, false);
  });

  onDestroy(() => abortCtrl?.abort());
</script>

<div class="s3d-shell" data-testid="scene-studio-3d">
  <div class="s3d-locbar">
    <label>
      World
      <select aria-label="3D World pack" value={project.location.packId} onchange={(e) => onPackChange(e.currentTarget.value)}>
        {#each packs as pk (pk.id)}<option value={pk.id}>{pk.label}</option>{/each}
      </select>
    </label>
    <label class="grow">
      Location
      <select aria-label="3D Location" value={activeLocKey} onchange={(e) => onLocationChange(e.currentTarget.value)}>
        {#each locations as loc (loc.key)}<option value={loc.key}>{loc.label}</option>{/each}
      </select>
    </label>
    {#if onSnapBackdrop}
      <button type="button" class="s3d-btn amber" data-testid="scene3d-snap-2d" onclick={snapTo2DBackdrop}>Snap → 2D Backdrop</button>
    {/if}
    {#if onSwitch2D}
      <button type="button" class="s3d-btn" onclick={onSwitch2D}>2D Stage</button>
    {/if}
  </div>

  <div class="s3d-body">
    <div class="s3d-stage-col">
      <div class="s3d-viewport">
        <canvas
          bind:this={canvasEl}
          data-testid="scene3d-canvas"
          aria-label="3D Scene Studio viewport"
          oncontextmenu={(e) => e.preventDefault()}
          onpointerdown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            engine?.onPointerDown(e, {
              onSelect: (sel) => {
                if (!sel) return;
                if (sel.kind === 'actor') {
                  selectedActorId = sel.id;
                  tab = 'cast';
                } else {
                  selectedPropId = sel.id;
                  tab = 'props';
                }
              },
              onSnapHotspot: snapToHotspot,
            });
          }}
          onpointermove={(e) =>
            engine?.onPointerMove(e, (kind, id, x, y, z) => {
              if (kind === 'actor') {
                selectedActorId = id;
                upsertActorKey({ x, y, z });
              } else {
                const pr = project.props.find((q) => q.id === id);
                if (pr) {
                  pr.x = x;
                  pr.y = y;
                  pr.z = z;
                }
              }
            })}
          onpointerup={() => engine?.onPointerUp()}
          onpointercancel={() => engine?.onPointerUp()}
          onwheel={(e) =>
            engine?.onWheel(e, (kind, id, delta) => {
              if (kind === 'actor') {
                const cur = project.actors.find((a) => a.id === id);
                if (cur) {
                  selectedActorId = id;
                  upsertActorKey({ yawDeg: Math.round((sampleActorTrack(cur, frame).yawDeg + delta + 360) % 360) });
                }
              } else {
                const pr = project.props.find((q) => q.id === id);
                if (pr) pr.yawDeg = Math.round((pr.yawDeg + delta + 360) % 360);
              }
            })}
        ></canvas>

        {#if project.atmosphere.showGuides}
          <svg class="s3d-guides" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <rect x="5" y="5" width="90" height="90" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="0.3" stroke-dasharray="1.5 1.5" />
            <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="rgba(255,182,77,0.48)" stroke-width="0.25" />
            <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="rgba(255,182,77,0.48)" stroke-width="0.25" />
            <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="rgba(255,182,77,0.48)" stroke-width="0.25" />
            <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="rgba(255,182,77,0.48)" stroke-width="0.25" />
          </svg>
        {/if}

        <div class="s3d-hint">Drag floor to move · Click blue/green disc to snap · Orbit / WASD camera · Alt+Wheel rotate</div>
      </div>

      <div class="s3d-transport">
        <button
          type="button"
          class="s3d-btn amber"
          onclick={() => {
            if (!playing && frame >= project.frames - 1) frame = 0;
            playing = !playing;
            if (playing) engine?.releaseCameraToTrack();
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <label class="s3d-check"><input type="checkbox" bind:checked={loop} />Loop</label>
        <input
          type="range"
          min="0"
          max={project.frames - 1}
          step="1"
          aria-label="3D Timeline playhead"
          bind:value={frame}
          oninput={() => {
            playing = false;
            engine?.releaseCameraToTrack();
          }}
        />
        <span class="s3d-readout">{Math.round(frame) + 1} / {project.frames}</span>
        <span class="s3d-readout muted">{formatTime(project.atmosphere.timeMinutes)}</span>
      </div>
    </div>

    <aside class="s3d-inspector" aria-label="3D Scene Inspector">
      <div class="s3d-tabs" role="tablist">
        {#each [['cast', 'Cast'], ['camera', 'Camera'], ['props', 'Props'], ['look', 'Look'], ['export', 'Export']] as [id, label]}
          <button type="button" role="tab" aria-selected={tab === id} class:active={tab === id} onclick={() => (tab = id as typeof tab)}>
            {label}
          </button>
        {/each}
      </div>

      <div class="s3d-panel">
        {#if tab === 'cast'}
          <div class="s3d-chips">
            {#each project.actors as a (a.id)}
              <button
                type="button"
                class="s3d-chip"
                class:active={activeActor?.id === a.id}
                onclick={() => {
                  selectedActorId = a.id;
                  engine?.setSelection({ kind: 'actor', id: a.id });
                }}
              >
                {a.name}
              </button>
            {/each}
          </div>

          <div class="s3d-row">
            <select aria-label="Select NPC to add" bind:value={npcPickId}>
              {#each npcs as n (n.id)}<option value={n.id}>{n.name} ({n.species})</option>{/each}
            </select>
            <button type="button" class="s3d-btn" disabled={project.actors.length >= 4} onclick={addActorFromNpc}>+ Add</button>
          </div>

          {#if activeActor && activeActorSample}
            <div class="s3d-grid2">
              <label>
                Clip
                <select aria-label="Actor clip" value={activeActorSample.clip} onchange={(e) => upsertActorKey({ clip: e.currentTarget.value })}>
                  {#each BODY_ANIMATION_CATALOG as entry (entry.id)}<option value={entry.id}>{entry.label}</option>{/each}
                  {#each modClips as mc (mc.id)}<option value={`mod:${mc.id}`}>{mc.label}</option>{/each}
                </select>
              </label>
              <label>
                Expression
                <select
                  aria-label="Actor expression"
                  value={activeActorSample.expression}
                  onchange={(e) => upsertActorKey({ expression: e.currentTarget.value })}
                >
                  {#each EXPRESSIONS as ex}<option value={ex}>{ex}</option>{/each}
                </select>
              </label>
              <label>
                Wear mode
                <select
                  aria-label="Actor wear mode"
                  value={activeActor.wear}
                  onchange={(e) => {
                    const next = e.currentTarget.value as Scene3DWear;
                    if (canUseWearMode(activeActor.palette, next)) activeActor.wear = next;
                  }}
                >
                  <option value="clothed">Outfit</option>
                  <option value="basewear">Basewear</option>
                  {#if canUseWearMode(activeActor.palette, 'uncensored')}
                    <option value="uncensored">Figure (18+)</option>
                  {/if}
                </select>
              </label>
              <label>
                Snap furniture
                <select
                  aria-label="Snap actor to furniture"
                  value={activeActorSample.anchorId ?? ''}
                  onchange={(e) => {
                    const spot = spots.find((h) => h.id === e.currentTarget.value);
                    if (spot) snapToHotspot(spot);
                  }}
                >
                  <option value="">Choose spot…</option>
                  {#each spots as h (h.id)}<option value={h.id}>{h.label}</option>{/each}
                </select>
              </label>
            </div>

            <div class="s3d-grid2">
              <label>
                X · {activeActorSample.x.toFixed(2)}m<input
                  type="range"
                  min="-12"
                  max="12"
                  step="0.05"
                  value={activeActorSample.x}
                  oninput={(e) => upsertActorKey({ x: Number(e.currentTarget.value) })}
                />
              </label>
              <label>
                Z · {activeActorSample.z.toFixed(2)}m<input
                  type="range"
                  min="-12"
                  max="12"
                  step="0.05"
                  value={activeActorSample.z}
                  oninput={(e) => upsertActorKey({ z: Number(e.currentTarget.value) })}
                />
              </label>
              <label>
                Y · {activeActorSample.y.toFixed(2)}m<input
                  type="range"
                  min="0"
                  max="3"
                  step="0.02"
                  value={activeActorSample.y}
                  oninput={(e) => upsertActorKey({ y: Number(e.currentTarget.value) })}
                />
              </label>
              <label>
                Yaw · {Math.round(activeActorSample.yawDeg)}°<input
                  type="range"
                  min="0"
                  max="360"
                  step="1"
                  value={activeActorSample.yawDeg}
                  oninput={(e) => upsertActorKey({ yawDeg: Number(e.currentTarget.value) })}
                />
              </label>
            </div>

            <div class="s3d-row wrap">
              <button type="button" class="s3d-btn" onclick={() => upsertActorKey({})}>Key Actor</button>
              <button type="button" class="s3d-btn" disabled={activeActor.keys.length <= 1} onclick={deleteActorKey}>Del Key</button>
              <button type="button" class="s3d-btn" disabled={project.actors.length <= 1} onclick={() => removeActor(activeActor.id)}>Remove</button>
            </div>
            <div class="s3d-keystrip">
              {#each activeActor.keys as k (k.frame)}
                <button type="button" class="s3d-mini" class:active={k.frame === frame} onclick={() => (frame = k.frame)}>{k.frame + 1}f</button>
              {/each}
            </div>
          {/if}
        {:else if tab === 'camera'}
          <span class="s3d-label">1-Click Framing Presets</span>
          <div class="s3d-row wrap">
            {#each [['wide', 'Wide'], ['medium', 'Medium'], ['closeup', 'Close-up'], ['ots', 'OTS'], ['two-shot', 'Two-Shot']] as [id, label]}
              <button type="button" class="s3d-btn" onclick={() => applyShotPreset(id as Scene3DShotPreset)}>{label}</button>
            {/each}
          </div>
          <label class="s3d-check"><input type="checkbox" bind:checked={project.atmosphere.showGuides} />Rule-of-thirds &amp; safe frame</label>
          <div class="s3d-row wrap">
            <button type="button" class="s3d-btn amber" onclick={() => keyCameraNow('smooth')}>Key Smooth</button>
            <button type="button" class="s3d-btn" onclick={() => keyCameraNow('linear')}>Key Linear</button>
            <button type="button" class="s3d-btn" onclick={() => keyCameraNow('cut')}>Key Cut</button>
          </div>
          <div class="s3d-keystrip">
            {#each project.cameraKeys as ck (ck.frame)}
              <button
                type="button"
                class="s3d-mini"
                class:active={ck.frame === frame}
                onclick={() => {
                  frame = ck.frame;
                  engine?.releaseCameraToTrack();
                }}
              >
                {ck.frame + 1}f · {ck.transition}
              </button>
            {/each}
          </div>
        {:else if tab === 'props'}
          {#if project.location.mode === 'interior'}
            <label class="s3d-label">
              Furnish the room as
              <select class="s3d-input" data-testid="scene-set" value={project.set?.id ?? ''} onchange={(e) => useSet(e.currentTarget.value)}>
                <option value="">It is</option>
                {#if project.set && !sets.some((t) => t.id === project.set?.id)}<option value={project.set.id}>{project.set.name}</option>{/if}
                {#each sets as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
              </select>
            </label>
          {/if}
          {#if libraryProps.length > 0}
            <span class="s3d-label">From My Library (Solo-Active)</span>
            <div class="s3d-prop-list">
              {#each libraryProps as lp (lp.id)}
                <button type="button" class="s3d-prop-item" onclick={() => dropLibraryProp(lp)}>
                  <span>{lp.name}</span><small>{lp.era}</small>
                </button>
              {/each}
            </div>
          {/if}
          <input class="s3d-input" type="search" placeholder="Search props & vehicles…" bind:value={propSearch} />
          <div class="s3d-prop-list">
            {#each filteredCatalog as entry (entry.id)}
              <button type="button" class="s3d-prop-item" onclick={() => dropCatalogProp(entry.id)}>
                <span>{entry.label}</span><small>{entry.category}</small>
              </button>
            {/each}
          </div>
          {#if customSlots.length}
            <span class="s3d-label">Uploaded Custom GLB Slots</span>
            <div class="s3d-chips">
              {#each customSlots as slot (slot.slotKey)}
                <button
                  type="button"
                  class="s3d-chip"
                  onclick={() => {
                    const id = `prop-${Date.now().toString(36)}`;
                    project.props.push({ id, label: slot.filename, customSlotKey: slot.slotKey, x: 0, y: 0, z: 0, yawDeg: 0, scale: 1 });
                    selectedPropId = id;
                  }}
                >
                  {slot.filename}
                </button>
              {/each}
            </div>
          {/if}
          {#if activeProp}
            <div class="s3d-grid2">
              <label>X · {activeProp.x.toFixed(2)}m<input type="range" min="-12" max="12" step="0.05" bind:value={activeProp.x} /></label>
              <label>Z · {activeProp.z.toFixed(2)}m<input type="range" min="-12" max="12" step="0.05" bind:value={activeProp.z} /></label>
              <label>Yaw · {Math.round(activeProp.yawDeg)}°<input type="range" min="0" max="360" step="1" bind:value={activeProp.yawDeg} /></label>
              <label>Scale · {activeProp.scale.toFixed(2)}×<input type="range" min="0.2" max="3" step="0.05" bind:value={activeProp.scale} /></label>
            </div>
            <button type="button" class="s3d-btn" onclick={() => (project.props = project.props.filter((p) => p.id !== activeProp.id))}>
              Remove {activeProp.label}
            </button>
          {/if}
        {:else if tab === 'look'}
          <span class="s3d-label">Time of Day · {formatTime(project.atmosphere.timeMinutes)}</span>
          <div class="s3d-row wrap">
            {#each SCENE3D_TIME_PRESETS as tp}
              <button type="button" class="s3d-btn" onclick={() => (project.atmosphere.timeMinutes = tp.minutes)}>{tp.label}</button>
            {/each}
          </div>
          <input type="range" min="0" max="1439" step="5" aria-label="Time of day" bind:value={project.atmosphere.timeMinutes} />
          <div class="s3d-grid2">
            <label>
              Weather
              <select aria-label="Weather" bind:value={project.atmosphere.weather}>
                {#each SCENE3D_WEATHER_OPTIONS as wx}<option value={wx.id}>{wx.label}</option>{/each}
              </select>
            </label>
            <label>
              Art / Shader
              <select aria-label="Shader look" bind:value={project.atmosphere.shader}>
                {#each SCENE3D_SHADER_OPTIONS as sh}<option value={sh.id}>{sh.label}</option>{/each}
              </select>
            </label>
            <label>
              Key · {project.atmosphere.keyIntensity.toFixed(2)}<input
                type="range"
                min="0"
                max="2.5"
                step="0.05"
                bind:value={project.atmosphere.keyIntensity}
              />
            </label>
            <label>
              Fill · {project.atmosphere.fillIntensity.toFixed(2)}<input
                type="range"
                min="0"
                max="2.5"
                step="0.05"
                bind:value={project.atmosphere.fillIntensity}
              />
            </label>
            <label>
              Rim · {project.atmosphere.rimIntensity.toFixed(2)}<input
                type="range"
                min="0"
                max="2.5"
                step="0.05"
                bind:value={project.atmosphere.rimIntensity}
              />
            </label>
            <label>
              Warmth · {project.atmosphere.warmth.toFixed(2)}<input
                type="range"
                min="-1"
                max="1"
                step="0.05"
                bind:value={project.atmosphere.warmth}
              />
            </label>
          </div>
        {:else}
          <span class="s3d-label">Project File</span>
          <div class="s3d-row wrap">
            <button type="button" class="s3d-btn" onclick={saveProjectJson}>Save JSON</button>
            <button type="button" class="s3d-btn" onclick={() => importFileEl?.click()}>Open JSON</button>
            <input hidden type="file" accept=".json" bind:this={importFileEl} onchange={() => void loadProjectJson(importFileEl?.files?.[0])} />
          </div>
          <span class="s3d-label">Pictures and video</span>
          <div class="s3d-col-btns">
            <button type="button" class="s3d-btn" disabled={busy} data-testid="scene3d-png" onclick={() => void runExport('png')}>PNG Still</button>
            <button type="button" class="s3d-btn" disabled={busy} onclick={() => void runExport('frames')}>PNG Sequence (.zip)</button>
            <button type="button" class="s3d-btn" disabled={busy} data-testid="scene3d-webm" onclick={() => void runExport('webm')}>
              WebM Video
            </button>
          </div>
          {#if busy}<button type="button" class="s3d-btn" onclick={() => abortCtrl?.abort()}>Cancel</button>{/if}
          <span class="s3d-label">3D scene</span>
          <ExportPanel
            make={sceneFile}
            options={['textures', 'whole', 'toon', 'middle']}
            disabled={busy}
            testids={{ 'blender-zip': 'scene3d-blender', glb: 'scene3d-glb', stl: 'scene3d-stl' }}
          />
        {/if}
      </div>

      <div class="s3d-status" role="status">{status}</div>
    </aside>
  </div>
</div>

<style>
  .s3d-shell {
    display: flex;
    flex-direction: column;
    height: calc(100vh - 58px);
    min-height: 0;
    background: #141821;
    color: #f4f1ea;
    font-size: 0.84rem;
    min-width: 0;
  }
  .s3d-locbar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.11);
    background: #1a202c;
  }
  .s3d-locbar label {
    display: grid;
    gap: 0.15rem;
    font-size: 0.72rem;
    color: #b8c2d3;
    min-width: 140px;
  }
  .s3d-locbar label.grow {
    flex: 1 1 220px;
  }
  .s3d-body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 340px;
  }
  .s3d-stage-col {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    padding: 0.65rem;
    gap: 0.5rem;
  }
  .s3d-viewport {
    position: relative;
    flex: 1;
    min-height: 280px;
    border-radius: 12px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: #0d1016;
  }
  .s3d-viewport canvas {
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
  }
  .s3d-guides {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .s3d-hint {
    position: absolute;
    left: 10px;
    bottom: 8px;
    background: rgba(14, 18, 28, 0.74);
    color: #d7dfed;
    font-size: 0.72rem;
    padding: 4px 8px;
    border-radius: 6px;
    pointer-events: none;
    max-width: calc(100% - 20px);
  }
  .s3d-transport {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    background: #1a202c;
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 10px;
    padding: 0.45rem 0.65rem;
    flex-wrap: wrap;
  }
  .s3d-transport input[type='range'] {
    flex: 1 1 140px;
    min-width: 0;
    accent-color: #ffb64d;
  }
  .s3d-inspector {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    border-left: 1px solid rgba(255, 255, 255, 0.11);
    background: #1a202c;
  }
  .s3d-tabs {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    border-bottom: 1px solid rgba(255, 255, 255, 0.11);
  }
  .s3d-tabs button {
    border: 0;
    background: transparent;
    color: #b6c0d1;
    padding: 0.6rem 0.25rem;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
    border-bottom: 2px solid transparent;
  }
  .s3d-tabs button.active {
    color: #ffb64d;
    border-bottom-color: #ffb64d;
  }
  .s3d-panel {
    flex: 1;
    overflow: auto;
    padding: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    min-width: 0;
  }
  .s3d-grid2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }
  .s3d-grid2 label {
    display: grid;
    gap: 0.2rem;
    font-size: 0.76rem;
    color: #c8d1e2;
    min-width: 0;
  }
  .s3d-row {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    min-width: 0;
  }
  .s3d-row.wrap {
    flex-wrap: wrap;
  }
  .s3d-chips,
  .s3d-keystrip {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .s3d-btn,
  .s3d-chip,
  .s3d-mini,
  select,
  .s3d-input {
    min-height: 34px;
    border-radius: 8px;
    border: 1px solid #485265;
    background: #252c3b;
    color: #f4f1ea;
    font: inherit;
    font-size: 0.8rem;
    padding: 0.32rem 0.6rem;
    min-width: 0;
  }
  select,
  .s3d-input {
    width: 100%;
  }
  .s3d-btn,
  .s3d-chip,
  .s3d-mini {
    cursor: pointer;
  }
  .s3d-btn:hover,
  .s3d-chip:hover,
  .s3d-mini:hover {
    border-color: #ffb64d;
  }
  .s3d-btn.amber,
  .s3d-chip.active,
  .s3d-mini.active {
    background: #ffb64d;
    border-color: #ffb64d;
    color: #211604;
    font-weight: 700;
  }
  .s3d-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .s3d-mini {
    min-height: 28px;
    font-size: 0.74rem;
    padding: 0.2rem 0.5rem;
  }
  .s3d-check {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.8rem;
  }
  .s3d-col-btns {
    display: grid;
    gap: 0.45rem;
  }
  .s3d-prop-list {
    display: grid;
    gap: 0.25rem;
    max-height: 210px;
    overflow: auto;
  }
  .s3d-prop-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.38rem 0.55rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: #232a38;
    color: #f4f1ea;
    cursor: pointer;
    font: inherit;
    font-size: 0.78rem;
    text-align: left;
  }
  .s3d-prop-item small {
    color: #9eaabf;
  }
  .s3d-label {
    font-size: 0.74rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #9eaabf;
    font-weight: 700;
  }
  .s3d-readout {
    font-variant-numeric: tabular-nums;
    font-size: 0.78rem;
    white-space: nowrap;
  }
  .s3d-readout.muted {
    color: #9eaabf;
  }
  .s3d-status {
    padding: 0.45rem 0.75rem;
    border-top: 1px solid rgba(255, 255, 255, 0.11);
    color: #b8c2d3;
    font-size: 0.76rem;
    min-height: 28px;
    overflow-wrap: anywhere;
  }
  input[type='range'] {
    width: 100%;
    accent-color: #ffb64d;
  }
  @media (max-width: 780px) {
    .s3d-shell {
      height: auto;
      min-height: 100vh;
    }
    .s3d-body {
      grid-template-columns: minmax(0, 1fr);
    }
    .s3d-viewport {
      height: 300px;
      flex: none;
    }
    .s3d-inspector {
      border-left: 0;
      border-top: 1px solid rgba(255, 255, 255, 0.11);
    }
  }
</style>
