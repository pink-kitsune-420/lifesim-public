<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    BUILTIN_POSES,
    POSE_CATALOG,
    activeImageSource,
    artOf,
    assetStore,
    bodyDiagramSvg,
    buildAssetCatalog,
    exportUnifiedArtPack,
    floorplanOfPlace,
    generateSingleAsset,
    importUnifiedArtPack,
    indoorPainting,
    itemArtSvg,
    loadCutsceneMode,
    loadStoredAssets,
    loadVideoConfig,
    recipeDishSvg,
    renderOpenPosePng,
    resolveChunkMapAsset,
    resolveInteriorMapAsset,
    resolvePoseAsset,
    resolveTownMapAsset,
    saveCustomAsset,
    saveCutsceneMode,
    saveVideoConfig,
    skillEmblemSvg,
    stationBackdropSvg,
    websiteBannerSvg,
    worldMapChunkDb,
    worldOf,
    worldRulesOf,
    type ArtEntry,
    type CutsceneMode,
    type VideoBackendKind,
  } from '@lifesim/bundled';
  import type { CutsceneAiSourceMode } from '@lifesim/bundled';
  import { pictureFile } from '../lib/pictures';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { artTick, backgroundOn, setBackground } from '../lib/art-queue';
  import {
    clearCutsceneCache,
    cutsceneCacheStats,
    cutscenePregenState,
    loadCutscenePrefs,
    onCutscenePregenChange,
    runCutscenePregen,
    saveCutscenePrefs,
    stopCutscenePregen,
    type CutsceneAutoRenderMode,
    type CutsceneBgPregenMode,
    type CutsceneMotionMode,
    type CutsceneVisualMode,
  } from '../lib/cutscene-pregen';
  import ModelSetupWizard from './ModelSetupWizard.svelte';

  // Unified Pictures & Game Asset Generator: Places, People, Items & Gear, Web Banners, and Moments.
  let tick = $state(0);
  const game = session.game!;
  const defs = game.content.art.all();
  type PictureSubKind = 'place' | 'room' | 'map' | 'person' | 'item' | 'web' | 'moment' | 'recipe' | 'station' | 'body' | 'skill' | 'pose';
  type MacroGroup = 'worlds' | 'characters' | 'items' | 'cutscenes';
  const initialKind: PictureSubKind = ui.picturesTab ?? (defs.length ? 'place' : 'room');
  function macroForKind(k: PictureSubKind): MacroGroup {
    if (k === 'person' || k === 'pose' || k === 'body') return 'characters';
    if (k === 'item' || k === 'recipe' || k === 'skill' || k === 'web') return 'items';
    return 'worlds';
  }
  let macro = $state<MacroGroup>(macroForKind(initialKind));
  let kind = $state<PictureSubKind>(initialKind);
  function selectMacro(next: MacroGroup) {
    macro = next;
    if (next === 'worlds' && macroForKind(kind) !== 'worlds') kind = defs.length ? 'place' : 'room';
    else if (next === 'characters' && macroForKind(kind) !== 'characters') kind = defs.length ? 'person' : 'pose';
    else if (next === 'items' && macroForKind(kind) !== 'items') kind = 'item';
  }
  const vidInit = loadVideoConfig();
  let vidBackend = $state<VideoBackendKind>(vidInit.backend);
  let vidEndpoint = $state(vidInit.endpoint);
  let vidModel = $state(vidInit.model ?? '');
  let cutsceneMode = $state<CutsceneMode>(loadCutsceneMode());
  const isAssetTab = (k: string) => ['room', 'map', 'item', 'web', 'recipe', 'station', 'body', 'skill', 'pose'].includes(k);
  const TAB_BATCH_LABELS: Record<string, string> = {
    room: 'Interior Rooms',
    map: 'Illustrated Maps',
    item: 'Items',
    web: 'Web Banners',
    recipe: 'Cooked Dishes',
    station: 'Minigame Stations',
    body: 'Body Diagrams',
    skill: 'Skill Emblems',
    pose: 'Character Poses',
  };
  $effect(() => {
    if (ui.picturesTab) {
      kind = ui.picturesTab;
      ui.picturesTab = null;
    }
  });
  let open = $state<string | null>(null);
  let note = $state<string | null>(null);
  let errorNote = $state<string | null>(null);
  let looking = $state(true);
  let background = $state(backgroundOn());
  let styleOverride = $state(typeof game.world.flags.styleOverride === 'string' ? game.world.flags.styleOverride : '');
  function saveStyleOverride() {
    const next = styleOverride.trim();
    if (next !== (game.world.flags.styleOverride ?? '')) session.mutate((g) => g.setFlag(undefined, 'styleOverride', next));
  }
  let generatingKey = $state<string | null>(null);
  let batchBusy = $state(false);
  let showSetup = $state(false);
  let csPrefs = $state(loadCutscenePrefs());
  let csStats = $state({ totalBeats: 0, baseCached: 0, charCached: 0 });
  let pregenTick = $state(0);

  async function refreshCutsceneStats() {
    csStats = await cutsceneCacheStats(game);
  }
  const offPregen = onCutscenePregenChange(() => {
    pregenTick++;
    if (!cutscenePregenState.running) void refreshCutsceneStats();
  });

  let pending = false;
  const bump = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      tick++;
    });
  };
  const offs = [...defs.map((d) => d.onChange?.(bump) ?? (() => {})), assetStore.onChange(bump)];
  onDestroy(() => {
    offs.forEach((off) => off());
    offPregen();
  });

  // Load any stored scenes, portraits, and item/web raster assets from save storage.
  void (async () => {
    for (const item of artOf(game)) await game.content.art.get(item.by)?.find?.(item);
    await loadStoredAssets(game);
    await refreshCutsceneStats();
    looking = false;
    tick++;
  })();

  const v = $derived.by(() => {
    tick;
    session.version;
    const modItems = artOf(game);
    const assetItems = buildAssetCatalog(game, styleOverride);
    const items = [...modItems, ...assetItems];
    const rules = worldRulesOf(game);
    const imgSource = activeImageSource(game);

    const rasterUrl = (i: ArtEntry): string | undefined =>
      i.by === 'bundled.assets' ? assetStore.get(i.key) : game.content.art.get(i.by)?.url?.(i.key);

    const previewUrl = (i: ArtEntry): string | undefined => {
      const r = rasterUrl(i);
      if (r) return r;
      if (i.kind === 'room') return indoorPainting(i.note ?? 'living', 'day', 'clear');
      if (i.kind === 'map') {
        if (i.subject.startsWith('town:')) return resolveTownMapAsset(game).svgUrl;
        if (i.subject.startsWith('chunk:')) {
          const parts = i.subject.slice('chunk:'.length).split(':');
          const cy = Number(parts.pop());
          const cx = Number(parts.pop());
          if (Number.isFinite(cx) && Number.isFinite(cy)) {
            return resolveChunkMapAsset(worldMapChunkDb.getChunk(game.world, cx, cy)).svgUrl;
          }
        }
        if (i.subject.startsWith('interior:')) {
          const pl = game.world.places[i.subject.slice('interior:'.length)];
          const fp = floorplanOfPlace(pl);
          if (pl && fp) return resolveInteriorMapAsset(pl, fp).svgUrl;
        }
      }
      if (i.kind === 'item') return itemArtSvg({ id: i.subject, label: i.label, category: i.note });
      if (i.kind === 'web') return websiteBannerSvg({ domain: i.subject, title: i.label, category: i.note }, rules);
      if (i.kind === 'recipe') return recipeDishSvg({ id: i.subject, label: i.label, category: i.note });
      if (i.kind === 'station') return stationBackdropSvg(i.subject);
      if (i.kind === 'body') {
        const [scId, side] = i.subject.split(':');
        return bodyDiagramSvg(scId || 'human', side === 'back' ? 'back' : 'front');
      }
      if (i.kind === 'skill') return skillEmblemSvg(i.subject, i.label);
      if (i.kind === 'pose') return resolvePoseAsset(i.subject).templateUrl;
      return undefined;
    };

    const st = defs.map((d) => d.status?.()).filter((s) => !!s);
    const hasPlaces = modItems.some((i) => i.kind === 'place');
    const hasPeople = modItems.some((i) => i.kind === 'person');
    const hasMoments = modItems.some((i) => i.kind === 'moment');

    return {
      items,
      modItems,
      assetItems,
      rasterUrl,
      previewUrl,
      shown: items.filter((i) => i.kind === kind),
      made: items.filter((i) => !!rasterUrl(i)).length,
      drawing: st.some((s) => s.drawing) || !!generatingKey || batchBusy,
      waiting: st.reduce((n, s) => n + s.waiting, 0),
      paused: st.some((s) => s.paused),
      canDraw: st.some((s) => s.canDraw) || !!imgSource,
      hasAssetSource: !!imgSource,
      error: errorNote ?? st.find((s) => s.lastError)?.lastError ?? null,
      world: worldOf(game),
      hasPlaces,
      hasPeople,
      hasMoments,
    };
  });

  const review = $derived(open ? v.items.find((i) => i.key === open) : undefined);

  function makeRest() {
    const seen = new Set(defs.flatMap((d) => d.seenNow?.(game) ?? []));
    const missing = v.modItems.filter((i) => !v.rasterUrl(i));
    for (const d of defs) {
      const mine = missing.filter((i) => i.by === d.id);
      d.queue?.(
        mine.filter((i) => seen.has(i.key)),
        true,
      );
      d.queue?.(mine.filter((i) => !seen.has(i.key)));
    }
    if (v.paused) for (const d of defs) d.pause?.(false);
  }

  function pause(p: boolean) {
    for (const d of defs) d.pause?.(p);
  }

  async function redo(item: ArtEntry) {
    errorNote = null;
    if (item.by === 'bundled.assets') {
      generatingKey = item.key;
      try {
        await generateSingleAsset(game, item, { styleOverride, redoSeed: Math.floor(Math.random() * 1_000_000) });
        note = `Generated fresh artwork for ${item.label}.`;
      } catch (err) {
        errorNote = err instanceof Error ? err.message : String(err);
      } finally {
        generatingKey = null;
        tick++;
      }
      return;
    }
    const d = game.content.art.get(item.by);
    if (!d?.redo) return;
    await d.redo(game, item.key);
    const fresh = artOf(game).find((i) => i.by === item.by && i.subject === item.subject && i.note === item.note);
    if (fresh) {
      d.queue?.([fresh], true);
      open = fresh.key;
    }
    tick++;
  }

  async function generateTabAssets() {
    if (batchBusy || !v.hasAssetSource) return;
    const targets = v.shown.filter((i) => i.by === 'bundled.assets' && !v.rasterUrl(i));
    if (!targets.length) {
      note = 'Every asset in this tab already has custom artwork.';
      return;
    }
    batchBusy = true;
    errorNote = null;
    let made = 0;
    try {
      for (const entry of targets) {
        generatingKey = entry.key;
        await generateSingleAsset(game, entry, { styleOverride });
        made++;
        note = `Generated ${made} of ${targets.length} assets…`;
        tick++;
      }
      note = `Finished generating ${made} asset${made === 1 ? '' : 's'}.`;
    } catch (err) {
      errorNote = err instanceof Error ? err.message : String(err);
    } finally {
      generatingKey = null;
      batchBusy = false;
      tick++;
    }
  }

  async function uploadCustomAsset(item: ArtEntry, e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    errorNote = null;
    try {
      const url = await pictureFile(file);
      if (item.by === 'bundled.assets') {
        await saveCustomAsset(item.key, url);
      } else {
        await game.content.art.get(item.by)?.put?.(item, url);
      }
      note = `Saved custom image for ${item.label}.`;
      tick++;
    } catch (err) {
      errorNote = err instanceof Error ? err.message : String(err);
    }
  }

  async function savePack() {
    const pack = await exportUnifiedArtPack(game);
    const blob = new Blob([JSON.stringify(pack)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${v.world}.art-pack.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const extraCount = Object.keys(pack.assets ?? {}).length;
    note = `Saved an art pack (${pack.pictures.length} scenes/portraits${extraCount ? ` + ${extraCount} item/web assets` : ''}).`;
  }

  async function loadPack(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    errorNote = null;
    try {
      const raw = JSON.parse(await file.text()) as unknown;
      const r = await importUnifiedArtPack(game, raw);
      const parts = [`${r.added} scenes/portraits`];
      if (r.assetsAdded) parts.push(`${r.assetsAdded} item/web assets`);
      if (r.kept) parts.push(`${r.kept} future moments`);
      note = `Imported ${parts.join(', ')}.`;
    } catch (err) {
      errorNote = err instanceof Error ? err.message : String(err);
    }
    tick++;
  }

  async function downloadPoseTemplate(entry: ArtEntry) {
    const p = POSE_CATALOG.find((x) => x.id === entry.subject);
    if (!p) return;
    const png = await renderOpenPosePng(BUILTIN_POSES[p.poseKey], 512, 512);
    const a = document.createElement('a');
    a.href = png;
    a.download = `${p.id.replace(/[^a-z0-9-]+/gi, '_')}-openpose.png`;
    a.click();
    note = `Downloaded 512×512 OpenPose PNG template for ${p.label} (ready for ComfyUI ControlNet OpenPose).`;
  }
</script>

<div class="pictures">
  {#if review}
    {@const url = v.previewUrl(review)}
    {@const isRaster = !!v.rasterUrl(review)}
    <section class="review" aria-label="Asset: {review.label}">
      <div class="big" class:square={review.kind === 'item' || review.kind === 'person'}>
        {#if url}
          <img src={url} alt="{review.label}, {review.note ?? ''}" />
        {:else}
          <span>{v.canDraw ? 'Being drawn…' : 'Not made yet'}</span>
        {/if}
      </div>
      <div class="rev-head">
        <div>
          <h3>{review.label}</h3>
          {#if review.note}<p class="muted">{review.note} · {isRaster ? 'Custom / Generated raster' : 'Procedural Vector'}</p>{/if}
        </div>
      </div>

      {#if review.by === 'bundled.assets'}
        <label class="style-field">
          <span>Optional style prompt override</span>
          <input
            type="text"
            bind:value={styleOverride}
            onchange={saveStyleOverride}
            placeholder="e.g. cozy watercolor, retro ink print, studio clay…"
            maxlength="160"
          />
        </label>
      {/if}

      {#if v.error}<p class="bad" role="alert">{v.error}</p>{/if}
      {#if note}<p class="muted" role="status">{note}</p>{/if}

      <div class="buttons">
        {#if (review.by === 'bundled.assets' ? v.hasAssetSource : v.canDraw) && review.kind !== 'moment'}
          <button type="button" class="primary" disabled={generatingKey === review.key} onclick={() => void redo(review)}>
            {generatingKey === review.key ? 'Generating…' : isRaster ? 'Regenerate with AI' : 'Generate with AI'}
          </button>
        {:else if review.kind !== 'moment'}
          <button type="button" class="primary" onclick={() => (showSetup = true)}>Connect Image Model…</button>
        {/if}
        {#if review.kind === 'pose'}
          <button type="button" onclick={() => void downloadPoseTemplate(review)}>Download OpenPose PNG</button>
        {/if}
        <label class="file">Upload custom image…<input type="file" accept="image/*" onchange={(e) => void uploadCustomAsset(review, e)} /></label>
        <button type="button" onclick={() => (open = null)}>Back to all assets</button>
      </div>
    </section>
  {:else}
    <section aria-label="Asset Generator Status">
      <div
        class="progress"
        role="progressbar"
        aria-label="Custom assets made"
        aria-valuemin="0"
        aria-valuemax={v.items.length}
        aria-valuenow={v.made}
      >
        <span style="width:{v.items.length ? (100 * v.made) / v.items.length : 0}%"></span>
      </div>
      <p role="status">
        {v.made} of {v.items.length} custom raster assets{looking ? ' (loading…)' : ''}{v.drawing ? ' · generating…' : ''}{v.waiting
          ? ` · ${v.waiting} queued`
          : ''}{v.paused ? ' · paused' : ''} · procedural vector art active for all defaults
      </p>
      {#if v.error}<p class="bad">Last problem: {v.error}</p>{/if}

      <div class="buttons">
        <button type="button" class="primary" onclick={() => (showSetup = true)}>
          {v.canDraw ? 'AI & Art Setup Wizard' : 'Connect Local Image Model (Setup Wizard)'}
        </button>
        {#if isAssetTab(kind) && v.hasAssetSource}
          <button type="button" disabled={batchBusy} onclick={() => void generateTabAssets()}>
            {batchBusy ? 'Generating batch…' : `Generate missing ${TAB_BATCH_LABELS[kind] ?? 'Assets'}`}
          </button>
        {/if}
        {#if v.canDraw && defs.length && (kind === 'place' || kind === 'person')}
          {#if !v.waiting && !v.drawing}<button type="button" onclick={makeRest}>Make remaining scenes/portraits</button>{/if}
          {#if v.paused}<button type="button" onclick={() => pause(false)}>Go on</button>{:else if v.waiting || v.drawing}<button
              type="button"
              onclick={() => pause(true)}
            >
              Pause
            </button>{/if}
        {/if}
      </div>

      {#if isAssetTab(kind)}
        <label class="style-field">
          <span>Style prompt override (optional)</span>
          <input
            type="text"
            bind:value={styleOverride}
            onchange={saveStyleOverride}
            placeholder="e.g. warm hand-painted gouache, crisp isometric vector, editorial photography…"
            maxlength="160"
          />
        </label>
      {/if}

      {#if v.canDraw && defs.length}
        <label class="check">
          <input
            type="checkbox"
            checked={background}
            onchange={(e) => {
              background = e.currentTarget.checked;
              setBackground(background);
              if (background) artTick(game, true);
            }}
          />
          Make scene &amp; portrait pictures in the background while you play (pauses while chat AI replies)
        </label>
      {/if}
    </section>

    <div class="macro-tabs" role="tablist" aria-label="Pictures & Art groups">
      <button type="button" role="tab" aria-selected={macro === 'worlds'} onclick={() => selectMacro('worlds')}>Worlds &amp; Maps</button>
      <button type="button" role="tab" aria-selected={macro === 'characters'} onclick={() => selectMacro('characters')}>
        Characters &amp; Poses
      </button>
      <button type="button" role="tab" aria-selected={macro === 'items'} onclick={() => selectMacro('items')}>Items &amp; Life</button>
      <button type="button" role="tab" aria-selected={macro === 'cutscenes'} onclick={() => selectMacro('cutscenes')}>Cutscenes &amp; Video</button>
    </div>

    {#if macro !== 'cutscenes'}
      <div class="tabs sub-tabs" role="tablist" aria-label="Asset categories">
        {#if macro === 'worlds'}
          {#if v.hasPlaces}
            <button type="button" role="tab" aria-selected={kind === 'place'} onclick={() => (kind = 'place')}>Places</button>
          {/if}
          <button type="button" role="tab" aria-selected={kind === 'room'} onclick={() => (kind = 'room')}>
            Interior Rooms ({v.items.filter((i) => i.kind === 'room').length})
          </button>
          <button type="button" role="tab" aria-selected={kind === 'map'} onclick={() => (kind = 'map')}>
            Maps ({v.items.filter((i) => i.kind === 'map').length})
          </button>
          <button type="button" role="tab" aria-selected={kind === 'station'} onclick={() => (kind = 'station')}>
            Stations ({v.items.filter((i) => i.kind === 'station').length})
          </button>
          {#if v.hasMoments}
            <button type="button" role="tab" aria-selected={kind === 'moment'} onclick={() => (kind = 'moment')}>Moments</button>
          {/if}
        {:else if macro === 'characters'}
          {#if v.hasPeople}
            <button type="button" role="tab" aria-selected={kind === 'person'} onclick={() => (kind = 'person')}>People</button>
          {/if}
          <button type="button" role="tab" aria-selected={kind === 'pose'} onclick={() => (kind = 'pose')}>
            Poses ({v.items.filter((i) => i.kind === 'pose').length})
          </button>
          <button type="button" role="tab" aria-selected={kind === 'body'} onclick={() => (kind = 'body')}>
            Bodies ({v.items.filter((i) => i.kind === 'body').length})
          </button>
        {:else if macro === 'items'}
          <button type="button" role="tab" aria-selected={kind === 'item'} onclick={() => (kind = 'item')}>
            Items &amp; Gear ({v.items.filter((i) => i.kind === 'item').length})
          </button>
          <button type="button" role="tab" aria-selected={kind === 'recipe'} onclick={() => (kind = 'recipe')}>
            Dishes ({v.items.filter((i) => i.kind === 'recipe').length})
          </button>
          <button type="button" role="tab" aria-selected={kind === 'skill'} onclick={() => (kind = 'skill')}>
            Skills ({v.items.filter((i) => i.kind === 'skill').length})
          </button>
          <button type="button" role="tab" aria-selected={kind === 'web'} onclick={() => (kind = 'web')}>
            Web Banners ({v.items.filter((i) => i.kind === 'web').length})
          </button>
        {/if}
      </div>

      <ul
        class="grid"
        class:items-grid={kind === 'item' || kind === 'recipe' || kind === 'skill' || kind === 'pose'}
        aria-label={kind === 'place'
          ? 'Pictures of places'
          : kind === 'room'
            ? 'Interior room assets'
            : kind === 'map'
              ? 'Illustrated SVG & AI map assets'
              : kind === 'person'
                ? 'Portraits'
                : kind === 'item'
                  ? 'Item and gear assets'
                  : kind === 'recipe'
                    ? 'Plated dish assets'
                    : kind === 'station'
                      ? 'Minigame station backdrops'
                      : kind === 'pose'
                        ? 'Character pose templates'
                        : kind === 'body'
                          ? 'Body schema diagrams'
                          : kind === 'skill'
                            ? 'Skill tree emblems'
                            : kind === 'web'
                              ? 'Website hero banners'
                              : 'Pictures of moments'}
      >
        {#each v.shown as item (item.key)}
          {@const url = v.previewUrl(item)}
          {@const isRaster = !!v.rasterUrl(item)}
          <li>
            <button
              type="button"
              class="tile"
              class:missing={!url}
              class:portrait={item.kind === 'person' || item.kind === 'item'}
              aria-label="{item.label}{item.note ? `, ${item.note}` : ''}{isRaster ? ' (custom art)' : ''}"
              onclick={() => (open = item.key)}
            >
              {#if url}<img src={url} alt="" loading="lazy" />{/if}
              <span class="badge-tag">{isRaster ? 'Custom' : item.by === 'bundled.assets' ? 'SVG' : ''}</span>
              <span class="cap">
                {item.label}{item.note && (session.detailView === 'detailed' || item.kind !== 'person') ? ` · ${item.note}` : ''}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    <section class="packs" aria-label="Art packs">
      <h3>Art packs</h3>
      <p class="muted">
        Export all generated scenes, portraits, item icons, and website banners into one portable <code>.art-pack.json</code>, or import a pack made
        with
        <code>npm run art</code> or your own Apache-2.0 / MIT image model.
      </p>
      <div class="buttons">
        <button type="button" onclick={savePack}>Save an art pack</button>
        <label class="file">Import an art pack…<input type="file" accept=".json,application/json" onchange={loadPack} /></label>
      </div>
      {#if note}<p class="muted" role="status">{note}</p>{/if}
    </section>

    {#if macro === 'cutscenes' || session.detailView === 'detailed'}
      <section class="packs" aria-label="Video AI and Cutscene Settings">
        <h3>Video AI &amp; Cutscenes</h3>
        <p class="muted">Configure optional Wan 2.1 / LTX-Video / AnimateDiff (ComfyUI) or OpenAI video endpoints for Tier 3 motion cutscenes.</p>
        <div class="form-grid">
          <label class="pic-field">
            <span>Video Backend</span>
            <select bind:value={vidBackend}>
              <option value="none">Offline Tier 1/2 Only</option>
              <option value="comfy-wan">ComfyUI · Wan 2.1</option>
              <option value="comfy-ltx">ComfyUI · LTX-Video</option>
              <option value="comfy-animatediff">ComfyUI · AnimateDiff</option>
              <option value="openai-video">OpenAI Video API</option>
            </select>
          </label>
          <label class="pic-field">
            <span>Cutscene Trigger Mode</span>
            <select bind:value={cutsceneMode}>
              <option value="milestones">Milestones</option>
              <option value="adaptive">Adaptive Live</option>
              <option value="off">Manual Only</option>
            </select>
          </label>
          {#if vidBackend !== 'none'}
            <label class="pic-field">
              <span>Endpoint URL</span>
              <input type="text" bind:value={vidEndpoint} placeholder="http://127.0.0.1:8188" />
            </label>
            <label class="pic-field">
              <span>Model</span>
              <input type="text" bind:value={vidModel} placeholder="wan2.1_i2v_480p_14B_fp8_e4m3fn.safetensors" />
            </label>
          {/if}
          <div class="field-action">
            <button
              type="button"
              onclick={() => {
                saveVideoConfig({ backend: vidBackend, endpoint: vidEndpoint.trim(), model: vidModel.trim() });
                saveCutsceneMode(cutsceneMode);
                note = `Saved Video AI (${vidBackend}) & cutscene mode (${cutsceneMode}).`;
              }}
            >
              Save Video Settings
            </button>
          </div>
        </div>

        <div class="cs-pregen-box">
          <h4>Cutscene Playback, Pre-generation &amp; Cache</h4>
          <div class="form-grid">
            <label class="pic-field">
              <span>Default View</span>
              <select
                value={csPrefs.visualMode}
                onchange={(e) => (csPrefs = saveCutscenePrefs({ visualMode: e.currentTarget.value as CutsceneVisualMode }))}
              >
                <option value="rig-2d">2D Rig (Steady)</option>
                <option value="skeleton-ref">2D Skeleton (OpenPose)</option>
                <option value="ai-auto">AI Cutscene (Auto-Fallback)</option>
              </select>
            </label>
            <label class="pic-field">
              <span>Camera Motion</span>
              <select value={csPrefs.motion} onchange={(e) => (csPrefs = saveCutscenePrefs({ motion: e.currentTarget.value as CutsceneMotionMode }))}>
                <option value="steady">Steady (Recommended)</option>
                <option value="gentle">Gentle Drift (AI Images)</option>
              </select>
            </label>
            <label class="pic-field">
              <span>Preferred AI Source</span>
              <select
                value={csPrefs.aiSourceMode}
                onchange={(e) => (csPrefs = saveCutscenePrefs({ aiSourceMode: e.currentTarget.value as CutsceneAiSourceMode }))}
              >
                <option value="character-model">Character Model (Pose-Guided)</option>
                <option value="base-model">Base Model (Backup Pack)</option>
              </select>
            </label>
            <label class="pic-field">
              <span>Auto-render AI</span>
              <select
                value={csPrefs.autoRenderAi}
                onchange={(e) => (csPrefs = saveCutscenePrefs({ autoRenderAi: e.currentTarget.value as CutsceneAutoRenderMode }))}
              >
                <option value="auto">Auto when connected</option>
                <option value="on">Always</option>
                <option value="off">Manual only</option>
              </select>
            </label>
            <label class="pic-field">
              <span>Background Pre-generation</span>
              <select
                value={csPrefs.bgPregen}
                onchange={(e) => {
                  csPrefs = saveCutscenePrefs({ bgPregen: e.currentTarget.value as CutsceneBgPregenMode });
                  note = `Background cutscene pre-generation: ${csPrefs.bgPregen}.`;
                }}
              >
                <option value="off">Off (On-Demand Only)</option>
                <option value="base-model">Base-Model Backup Pack</option>
                <option value="character-model">Character-Specific Cutscenes</option>
                <option value="both">Both (Base first, then Character)</option>
              </select>
            </label>
          </div>

          <p class="muted" style="margin: 0.5rem 0 0;">
            Cached: <strong>{csStats.baseCached} / {csStats.totalBeats}</strong> Base-Model beats ·
            <strong>{csStats.charCached} / {csStats.totalBeats}</strong> Character-Specific beats. Background pre-generation yields automatically to live
            AI chat.
          </p>

          {#if pregenTick >= 0 && cutscenePregenState.running}
            <div class="progress" style="margin-top: 0.45rem;" aria-label="Cutscene pre-generation progress">
              <span style="width: {cutscenePregenState.total ? Math.round((cutscenePregenState.done / cutscenePregenState.total) * 100) : 0}%"></span>
            </div>
            <p class="muted" role="status" style="margin: 0.25rem 0 0;">
              {cutscenePregenState.label} ({cutscenePregenState.done}/{cutscenePregenState.total})
            </p>
          {:else if cutscenePregenState.label}
            <p class="muted" role="status" style="margin: 0.3rem 0 0;">{cutscenePregenState.label}</p>
          {/if}

          <div class="buttons">
            <button
              type="button"
              disabled={!v.hasAssetSource || cutscenePregenState.running}
              onclick={() => void runCutscenePregen(game, 'base-model')}
            >
              Pre-generate Base-Model Pack
            </button>
            <button
              type="button"
              class="primary"
              disabled={!v.hasAssetSource || cutscenePregenState.running}
              onclick={() => void runCutscenePregen(game, 'character-model')}
            >
              Pre-generate Character Cutscenes
            </button>
            {#if cutscenePregenState.running}
              <button type="button" onclick={stopCutscenePregen}>Stop</button>
            {/if}
            <button
              type="button"
              disabled={cutscenePregenState.running}
              onclick={() =>
                void clearCutsceneCache().then(async () => {
                  await refreshCutsceneStats();
                  note = 'Cleared cached cutscene artwork.';
                })}
            >
              Clear Cutscene Cache
            </button>
          </div>
        </div>
      </section>
    {/if}
  {/if}
</div>

{#if showSetup}
  <ModelSetupWizard onClose={() => ((showSetup = false), tick++)} />
{/if}

<style>
  .pictures {
    display: grid;
    gap: 1rem;
    min-width: 0;
  }
  .progress {
    height: 10px;
    border-radius: 5px;
    background: var(--k-tile, var(--raised));
    overflow: hidden;
  }
  .progress span {
    display: block;
    height: 100%;
    background: var(--k-accent, var(--sodium));
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
  .buttons button,
  .file,
  .tabs button {
    min-height: 2.35rem;
    padding: 0 0.8rem;
    border-radius: 10px;
    background: var(--k-tile, var(--raised));
    border: 1px solid var(--k-line, var(--line));
    color: var(--k-ink, var(--paper));
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    cursor: pointer;
  }
  .buttons button.primary {
    background: var(--k-accent, var(--sodium));
    border-color: var(--k-accent, var(--sodium));
    color: var(--ink-on-accent);
  }
  .buttons button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .macro-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .macro-tabs button {
    min-height: 2.35rem;
    padding: 0 0.9rem;
    border-radius: var(--r-md);
    background: var(--k-tile, var(--raised));
    border: 1px solid var(--k-line, var(--line));
    color: var(--k-ink, var(--paper));
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .macro-tabs button[aria-selected='true'] {
    border-color: var(--k-accent, var(--sodium));
    background: var(--k-accent, var(--sodium));
    color: var(--ink-on-accent);
  }
  .form-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr));
    gap: 0.55rem 0.75rem;
    margin-top: 0.55rem;
    align-items: end;
  }
  .pic-field {
    display: grid;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--k-muted, var(--muted));
    min-width: 0;
  }
  .field-action {
    display: flex;
    align-items: end;
  }
  .field-action button {
    min-height: 2.25rem;
    padding: 0 0.85rem;
    border-radius: var(--r-md);
    background: var(--k-tile, var(--raised));
    border: 1px solid var(--k-line, var(--line));
    color: var(--k-ink, var(--paper));
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
  }
  .pictures :is(input[type='text'], select) {
    max-width: 100%;
    min-width: 0;
    width: 100%;
    min-height: 2.25rem;
    padding: 0.25rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--k-line, var(--line));
    color: var(--k-ink, var(--paper));
    font: inherit;
    font-size: var(--t-sm);
  }
  .style-field {
    display: grid;
    gap: 0.25rem;
    margin-top: 0.6rem;
    font-size: var(--t-xs);
    color: var(--k-muted, var(--muted));
  }
  .style-field input {
    min-height: 2.2rem;
    padding: 0.25rem 0.6rem;
    border-radius: 8px;
    background: var(--sunken);
    border: 1px solid var(--k-line, var(--line));
    color: var(--k-ink, var(--paper));
    font: inherit;
    font-size: var(--t-sm);
  }
  .check {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
    margin-top: 0.6rem;
    font-size: var(--t-sm);
  }
  .file {
    position: relative;
  }
  .file input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .file:focus-within {
    outline: 2px solid var(--k-accent, var(--sodium));
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .tabs.sub-tabs button {
    min-height: 2rem;
    padding: 0 0.7rem;
    border-radius: var(--r-pill);
  }
  .tabs button[aria-selected='true'] {
    border-color: var(--k-accent, var(--sodium));
    background: var(--k-accent, var(--sodium));
    color: var(--ink-on-accent);
  }
  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 10rem), 1fr));
    gap: 0.45rem;
  }
  .grid.items-grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 7.5rem), 1fr));
  }
  .tile {
    position: relative;
    width: 100%;
    aspect-ratio: 3 / 2;
    padding: 0;
    border-radius: 8px;
    overflow: hidden;
    border: 1px solid var(--k-line, var(--line));
    background: var(--k-tile, var(--raised));
    cursor: pointer;
  }
  .tile.portrait {
    aspect-ratio: 1;
  }
  .tile.missing {
    border-style: dashed;
  }
  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .badge-tag {
    position: absolute;
    top: 4px;
    right: 4px;
    font-size: 10px;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 999px;
    background: var(--scrim);
    color: var(--sodium);
  }
  .badge-tag:empty {
    display: none;
  }
  .cap {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    font-size: 11px;
    padding: 2px 5px;
    background: rgb(0 0 0 / 0.68);
    color: var(--paper);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .big {
    aspect-ratio: 3 / 2;
    max-width: 32rem;
    border-radius: 10px;
    overflow: hidden;
    background: var(--k-tile, var(--raised));
    border: 1px solid var(--k-line, var(--line));
    display: grid;
    place-items: center;
  }
  .big.square {
    aspect-ratio: 1;
    max-width: 18rem;
  }
  .big img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .rev-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .bad {
    color: var(--bad);
  }
  .muted {
    color: var(--k-muted, var(--muted));
    font-size: var(--t-sm);
  }
  h3 {
    margin: 0.4rem 0 0;
  }
  .cs-pregen-box {
    margin-top: 0.85rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--k-line, var(--line));
  }
  .cs-pregen-box h4 {
    margin: 0 0 0.45rem;
    font-size: var(--t-sm);
    color: var(--k-accent, var(--sodium));
  }
  @media (max-width: 640px) {
    .form-grid {
      grid-template-columns: 1fr;
    }
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .grid.items-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-height: 460px) {
    .form-grid,
    .grid {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    button,
    input,
    select {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
