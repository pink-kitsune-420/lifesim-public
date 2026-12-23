<script lang="ts">
  import { imageSourceFromContent } from '@lifesim/bundled';
  import type { ImageSource } from '@lifesim/images';
  import { onDestroy, untrack } from 'svelte';
  import { angleSetsFor } from '../../lib/presentation/modes';
  import { resolveRenderStyleFromRender } from '../../lib/rig3d/render-styles';
  import { session } from '../../lib/session.svelte';
  import {
    MAX_SPRITE_LOOP_CACHE_BYTES,
    SpriteLoopCache,
    spriteKey,
    type SpriteClip,
    type SpriteDirection,
    type SpriteRequest,
  } from '../../lib/rig2d/sprite-loop';
  import { bakeSpriteLoop, bakeSpriteSourceFrames, spriteZip, type SpriteSheet, type SpriteSourceFrames } from '../../lib/rig2d/bake-sprite-loop';
  import {
    SpritePolishStore,
    characterPolishSignature,
    chooseBackdropForFrames,
    composePolishedSheet,
    exportSpritePolishKitZip,
    loadImageFromDataUrl,
    polishDirectionRow,
    polishHeroCard,
    spritePolishBaseKey,
    type SpritePolishStrength,
  } from '../../lib/rig2d/sprite-ai-polish';

  let {
    palette,
    style,
    makeup,
    expression,
    name,
    close,
    download,
    imageSource = undefined,
    initialAngleSet = 'top-down-8',
    initialClip = 'walk',
    initialPolishOpen = false,
  }: Omit<SpriteRequest, 'clip' | 'treatment' | 'angleSet'> & {
    close: () => void;
    download: (blob: Blob, filename: string) => void;
    imageSource?: ImageSource | null;
    initialAngleSet?: string;
    initialClip?: SpriteClip;
    initialPolishOpen?: boolean;
  } = $props();

  const cache = new SpriteLoopCache<SpriteSheet>(MAX_SPRITE_LOOP_CACHE_BYTES, (evicted) => {
    evicted.canvas.width = 0;
    evicted.canvas.height = 0;
  });
  const polishStore = new SpritePolishStore();

  let angleSet = $state(untrack(() => initialAngleSet));
  let clip = $state<SpriteRequest['clip']>(untrack(() => initialClip));
  let treatment = $state<SpriteRequest['treatment']>('standard');
  let direction = $state<SpriteDirection>('S');
  let index = $state(0);
  let playing = $state(true);
  let light = $state(true);
  let completed = $state(0);
  let error = $state('');
  let saving = $state(false);
  let sheet = $state.raw<SpriteSheet>();
  let tile = $state<HTMLCanvasElement>();
  let large = $state<HTMLCanvasElement>();

  // Optional AI Polish state
  let polishOpen = $state(untrack(() => initialPolishOpen));
  let polishStrength = $state<SpritePolishStrength>('creative');
  let styleNote = $state('');
  let heroSeed = $state(42);
  let heroRawUrl = $state('');
  let heroCleanUrl = $state('');
  let polishedRowCanvases = $state.raw<Map<SpriteDirection, HTMLCanvasElement[]>>(new Map());
  let polishedRowRawUrls = $state.raw<Partial<Record<SpriteDirection, string>>>({});
  let polishedRowCleanUrls = $state.raw<Partial<Record<SpriteDirection, string[]>>>({});
  let polishedRowSeeds = $state.raw<Partial<Record<SpriteDirection, number>>>({});
  let showPolished = $state(true);
  let polishBusy = $state('');
  let polishAbort: AbortController | null = null;
  let sourceFramesCache: { key: string; data: SpriteSourceFrames } | null = null;
  let kitBusy = $state(false);

  const activeSource = $derived.by(() => {
    if (imageSource !== undefined) return imageSource;
    const content = session.game?.content ?? session.preview.content;
    const direct = imageSourceFromContent(content);
    if (direct) return direct;
    const s = session.modSettings.scenes;
    if (!s) return undefined;
    const kind = String(s.source ?? '');
    if (kind !== 'comfyui' && kind !== 'sdapi' && kind !== 'openai') return undefined;
    return imageSourceFromContent(content, {
      kind,
      endpoint: String(s.endpoint ?? ''),
      checkpoint: String(s.checkpoint ?? ''),
      apiKey: String(s.apiKey ?? ''),
      quality: String(s.quality ?? 'turbo') === 'standard' ? 'standard' : 'turbo',
      controlNetPoseModel: String(s.controlNetPoseModel ?? ''),
      controlNetMapModel: String(s.controlNetMapModel ?? ''),
    });
  });
  const request = $derived({ palette, style, makeup, expression, name, angleSet, clip, treatment });
  const key = $derived(spriteKey(request));
  const baseRequest = $derived({ palette, style, makeup, expression, name, angleSet, clip });
  const polishBaseKey = $derived(spritePolishBaseKey(baseRequest, polishStrength, styleNote, activeSource?.id ?? 'offline'));
  const baseMeta = $derived(sheet?.meta);
  const activeDirection = $derived.by((): SpriteDirection => {
    if (!baseMeta) return direction;
    return baseMeta.directionOrder.includes(direction) ? direction : baseMeta.directionOrder[0]!;
  });
  const polishedCount = $derived(polishedRowCanvases.size);
  const hasPolishedForDirection = $derived(polishedRowCanvases.has(activeDirection));
  const displayedSheet = $derived.by((): SpriteSheet | undefined => {
    if (!sheet) return undefined;
    if (!showPolished || polishedRowCanvases.size === 0) return sheet;
    const firstCell = polishedRowCanvases.values().next().value?.[0];
    return composePolishedSheet({
      baseMeta: sheet.meta,
      treatment,
      fallbackCanvas: sheet.canvas,
      polishedRows: polishedRowCanvases,
      polishMeta: {
        strength: polishStrength,
        styleNote: styleNote.trim(),
        heroSeed,
        providerId: activeSource?.id ?? 'cached',
        cellWidth: firstCell?.width ?? sheet.meta.frameWidth * 2,
        cellHeight: firstCell?.height ?? sheet.meta.frameHeight * 2,
      },
    });
  });
  const showingPolished = $derived(!!displayedSheet?.meta.aiPolish && displayedSheet.meta.aiPolish.polishedDirections.length > 0);
  const meta = $derived(displayedSheet?.meta);
  const activeRenderStyle = $derived(resolveRenderStyleFromRender(style.render));
  const pixelArt = $derived(
    treatment !== 'standard' || activeRenderStyle.surface.overlayPass === 'pixel-retro' || activeRenderStyle.surface.overlayPass === 'pixel-modern',
  );
  const zoom = $derived(treatment === 'standard' ? 2 : 3);
  const row = $derived.by(() => {
    if (!meta) return 0;
    const found = meta.directionOrder.indexOf(direction);
    return found >= 0 ? found : 0;
  });
  const frame = $derived(meta?.frames[row * meta.frameCount + index]);

  function freeSourceFrames() {
    if (!sourceFramesCache) return;
    for (const c of sourceFramesCache.data.frames) {
      if (c) {
        c.width = 0;
        c.height = 0;
      }
    }
    sourceFramesCache = null;
  }

  function freePolishedCanvases(map: Map<SpriteDirection, HTMLCanvasElement[]>) {
    for (const list of map.values()) {
      for (const c of list) {
        c.width = 0;
        c.height = 0;
      }
    }
  }

  $effect(() => {
    if (!meta) return;
    if (!meta.directionOrder.includes(direction) && meta.directionOrder[0]) {
      direction = meta.directionOrder[0];
    }
  });

  // Deterministic sprite bake + bounded LRU cache
  $effect(() => {
    const activeKey = key;
    const snapshot = untrack(() => request);
    const cached = cache.get(activeKey);
    if (cached) {
      sheet = cached;
      completed = cached.meta.frameCount;
      error = '';
      return;
    }
    const controller = new AbortController();
    sheet = undefined;
    completed = 0;
    error = '';
    const timer = setTimeout(async () => {
      try {
        const next = await bakeSpriteLoop(snapshot, controller.signal, (n) => (completed = n));
        if (controller.signal.aborted) {
          next.canvas.width = 0;
          next.canvas.height = 0;
          return;
        }
        cache.set(activeKey, next, next.meta.sheetWidth * next.meta.sheetHeight * 4);
        sheet = next;
      } catch (e) {
        if (!controller.signal.aborted) error = String(e);
      }
    }, 120);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

  // Rehydrate / invalidate AI Polish cache whenever polishBaseKey changes
  $effect(() => {
    const activePolishKey = polishBaseKey;
    polishAbort?.abort();
    polishAbort = null;
    polishBusy = '';
    const oldCanvases = untrack(() => polishedRowCanvases);
    freePolishedCanvases(oldCanvases);
    heroRawUrl = '';
    heroCleanUrl = '';
    polishedRowCanvases = new Map();
    polishedRowRawUrls = {};
    polishedRowCleanUrls = {};
    polishedRowSeeds = {};

    let cancelled = false;
    void (async () => {
      const saved = await polishStore.get(activePolishKey);
      if (cancelled || !saved) return;
      heroRawUrl = saved.heroRawUrl;
      heroCleanUrl = saved.heroCleanUrl;
      heroSeed = saved.heroSeed;
      polishedRowRawUrls = { ...saved.directionRawUrls };
      polishedRowCleanUrls = { ...saved.directionCleanUrls };
      polishedRowSeeds = { ...saved.directionSeeds };
      const hydrated = new Map<SpriteDirection, HTMLCanvasElement[]>();
      for (const [dir, urls] of Object.entries(saved.directionCleanUrls) as [SpriteDirection, string[]][]) {
        const canvases: HTMLCanvasElement[] = [];
        for (const u of urls) {
          const img = await loadImageFromDataUrl(u);
          if (cancelled) {
            freePolishedCanvases(hydrated);
            for (const c of canvases) {
              c.width = 0;
              c.height = 0;
            }
            return;
          }
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          c.getContext('2d')!.drawImage(img, 0, 0);
          canvases.push(c);
        }
        hydrated.set(dir, canvases);
      }
      if (!cancelled) {
        polishedRowCanvases = hydrated;
        showPolished = hydrated.size > 0;
      }
    })();
    return () => {
      cancelled = true;
    };
  });

  onDestroy(() => {
    polishAbort?.abort();
    freeSourceFrames();
    freePolishedCanvases(polishedRowCanvases);
    cache.clear();
  });

  function step(delta: number) {
    if (meta) index = (index + delta + meta.frameCount) % meta.frameCount;
  }

  $effect(() => {
    if (!playing || !meta) return;
    const timer = setInterval(() => step(1), meta.durationMs / meta.frameCount);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (!displayedSheet || !frame || !tile || !large) return;
    const { x, y, width, height } = frame;
    const tctx = tile.getContext('2d')!;
    tctx.imageSmoothingEnabled = false;
    tctx.clearRect(0, 0, tile.width, tile.height);
    tctx.drawImage(displayedSheet.canvas, x, y, width, height, 0, 0, tile.width, tile.height);

    const lctx = large.getContext('2d')!;
    lctx.imageSmoothingEnabled = !pixelArt;
    lctx.imageSmoothingQuality = 'high';
    lctx.clearRect(0, 0, large.width, large.height);
    lctx.drawImage(displayedSheet.canvas, x, y, width, height, 0, 0, large.width, large.height);
  });

  async function ensureSourceFrames(signal: AbortSignal): Promise<SpriteSourceFrames> {
    const baseKey = JSON.stringify(baseRequest);
    if (sourceFramesCache?.key === baseKey) return sourceFramesCache.data;
    freeSourceFrames();
    const data = await bakeSpriteSourceFrames(baseRequest, signal);
    if (signal.aborted) {
      for (const c of data.frames) {
        if (c) {
          c.width = 0;
          c.height = 0;
        }
      }
      throw new DOMException('Aborted', 'AbortError');
    }
    sourceFramesCache = { key: baseKey, data };
    return data;
  }

  async function persistPolish() {
    if (!heroRawUrl) return;
    await polishStore.put({
      key: polishBaseKey,
      updatedAt: Date.now(),
      heroRawUrl,
      heroCleanUrl,
      heroSeed,
      directionRawUrls: polishedRowRawUrls,
      directionCleanUrls: polishedRowCleanUrls,
      directionSeeds: polishedRowSeeds,
      characterSignature: characterPolishSignature({ name, palette, style, makeup, expression }),
      angleSet,
      clip,
      strength: polishStrength,
      styleNote: styleNote.trim(),
      providerId: activeSource?.id ?? 'cached',
    });
  }

  async function runHero(reroll = false) {
    if (!activeSource || polishBusy) return;
    if (reroll) heroSeed = (heroSeed + 1) % 2_000_000;
    const controller = new AbortController();
    polishAbort = controller;
    error = '';
    polishBusy = 'Baking high-res reference…';
    try {
      const source = await ensureSourceFrames(controller.signal);
      const backdrop = chooseBackdropForFrames(source.frames);
      polishBusy = 'Generating Hero reference…';
      const res = await polishHeroCard({
        source,
        request: baseRequest,
        imageSource: activeSource,
        strength: polishStrength,
        styleNote,
        seed: heroSeed,
        backdrop,
        signal: controller.signal,
      });
      res.cleanCanvas.width = 0;
      res.cleanCanvas.height = 0;
      if (controller.signal.aborted) return;
      heroRawUrl = res.rawUrl;
      heroCleanUrl = res.cleanUrl;
      await persistPolish();
    } catch (e) {
      if (!controller.signal.aborted) error = String(e);
    } finally {
      if (polishAbort === controller) polishAbort = null;
      polishBusy = '';
    }
  }

  async function runDirections(targets: SpriteDirection[], reroll = false) {
    if (!activeSource || !heroRawUrl || polishBusy || !sheet) return;
    const controller = new AbortController();
    polishAbort = controller;
    error = '';
    try {
      const source = await ensureSourceFrames(controller.signal);
      const backdrop = chooseBackdropForFrames(source.frames);
      const nextMap = new Map(polishedRowCanvases);
      const nextRaw = { ...polishedRowRawUrls };
      const nextClean = { ...polishedRowCleanUrls };
      const nextSeeds = { ...polishedRowSeeds };

      for (let i = 0; i < targets.length; i++) {
        const dir = targets[i]!;
        const rowIndex = source.meta.directionOrder.indexOf(dir);
        if (rowIndex < 0) continue;
        const seed = reroll ? ((nextSeeds[dir] ?? heroSeed + rowIndex * 101) + 17) % 2_000_000 : (nextSeeds[dir] ?? heroSeed + rowIndex * 101);
        polishBusy = `Polishing ${dir} (${i + 1} / ${targets.length})…`;
        const res = await polishDirectionRow({
          source,
          request: baseRequest,
          rowIndex,
          direction: dir,
          heroRawUrl,
          imageSource: activeSource,
          strength: polishStrength,
          styleNote,
          seed,
          backdrop,
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          for (const c of res.cells) {
            c.width = 0;
            c.height = 0;
          }
          return;
        }
        const prev = nextMap.get(dir);
        if (prev) {
          for (const c of prev) {
            c.width = 0;
            c.height = 0;
          }
        }
        nextMap.set(dir, res.cells);
        nextRaw[dir] = res.rawUrl;
        nextClean[dir] = res.cellUrls;
        nextSeeds[dir] = seed;
        polishedRowCanvases = new Map(nextMap);
        polishedRowRawUrls = { ...nextRaw };
        polishedRowCleanUrls = { ...nextClean };
        polishedRowSeeds = { ...nextSeeds };
        showPolished = true;
      }
      await persistPolish();
    } catch (e) {
      if (!controller.signal.aborted) error = String(e);
    } finally {
      if (polishAbort === controller) polishAbort = null;
      polishBusy = '';
    }
  }

  function cancelPolish() {
    polishAbort?.abort();
    polishAbort = null;
    polishBusy = '';
  }

  async function clearPolish() {
    cancelPolish();
    freePolishedCanvases(polishedRowCanvases);
    heroRawUrl = '';
    heroCleanUrl = '';
    polishedRowCanvases = new Map();
    polishedRowRawUrls = {};
    polishedRowCleanUrls = {};
    polishedRowSeeds = {};
    showPolished = false;
    await polishStore.delete(polishBaseKey);
  }

  async function exportKit() {
    if (!sheet || kitBusy) return;
    kitBusy = true;
    error = '';
    const controller = new AbortController();
    try {
      const source = await ensureSourceFrames(controller.signal);
      const blob = await exportSpritePolishKitZip({
        source,
        request: baseRequest,
        bakedSheet: sheet,
        strength: polishStrength,
        styleNote,
      });
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      download(blob, `${slug}-${angleSet}-${clip}-polish-kit.zip`);
    } catch (e) {
      error = String(e);
    } finally {
      kitBusy = false;
    }
  }

  async function save() {
    if (!displayedSheet) return;
    const source = displayedSheet;
    saving = true;
    try {
      const blob = await spriteZip(source);
      if (displayedSheet === source) {
        const suffix = showingPolished ? '-ai' : '';
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        download(blob, `${slug}-${angleSet}-${clip}-${treatment}${suffix}.zip`);
      }
    } catch (e) {
      error = String(e);
    } finally {
      saving = false;
    }
  }
</script>

<section aria-label="Sprite preview">
  <header><strong>Sprites</strong><small>{style.label}</small><button type="button" onclick={close}>Back to Studio</button></header>
  <div class="bar">
    <select aria-label="Sprite directions" bind:value={angleSet}>
      {#each angleSetsFor('sprite') as set}<option value={set.id}>{set.label}</option>{/each}
    </select>
    <select aria-label="Sprite clip" bind:value={clip}>
      <option value="walk">Walk</option>
      <option value="idle">Idle</option>
    </select>
    <select aria-label="Sprite treatment" bind:value={treatment}>
      <option value="standard">Standard</option>
      <option value="modern">Modern</option>
      <option value="retro">Retro</option>
    </select>
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if meta && frame}
    <div class="proof" class:light>
      <figure>
        <canvas bind:this={tile} class:pixel={pixelArt} width={frame.width} height={frame.height} aria-label="Native sprite"></canvas>
        <figcaption>1× · {frame.width} × {frame.height}</figcaption>
      </figure>
      <figure>
        <canvas bind:this={large} class:pixel={pixelArt} width={frame.width * zoom} height={frame.height * zoom} aria-label="Enlarged sprite"
        ></canvas>
        <figcaption>{zoom}×</figcaption>
      </figure>
    </div>
    <div class="bar" role="group" aria-label="Facing">
      {#each meta.directionOrder as facing}
        <button type="button" aria-pressed={frame.direction === facing} onclick={() => (direction = facing)}>
          {facing}{polishedRowCanvases.has(facing) ? '•' : ''}
        </button>
      {/each}
    </div>
    <div class="bar">
      <button type="button" aria-label="Previous sprite frame" onclick={() => ((playing = false), step(-1))}>◀</button>
      <button type="button" onclick={() => (playing = !playing)}>{playing ? 'Pause' : 'Play'}</button>
      <button type="button" aria-label="Next sprite frame" onclick={() => ((playing = false), step(1))}>▶</button>
      <output>{index + 1} / {meta.frameCount}</output>
      <button type="button" onclick={() => (light = !light)}>{light ? 'Dark' : 'Light'} background</button>
      <button type="button" aria-pressed={polishOpen} onclick={() => (polishOpen = !polishOpen)}>
        AI Polish{polishedCount > 0 ? ` (${polishedCount}/${meta.directionOrder.length})` : ''}
      </button>
    </div>

    {#if polishOpen}
      <div class="polish" role="region" aria-label="AI Polish controls">
        <div class="bar">
          <label>
            Strength
            <select aria-label="AI Polish strength" bind:value={polishStrength} disabled={!activeSource || !!polishBusy}>
              <option value="subtle">Subtle</option>
              <option value="creative">Creative</option>
              <option value="bold">Bold</option>
            </select>
          </label>
          <label>
            Seed
            <input
              aria-label="AI Polish hero seed"
              type="number"
              min="0"
              max="2000000"
              bind:value={heroSeed}
              disabled={!activeSource || !!polishBusy}
            />
          </label>
          <button type="button" disabled={kitBusy || !sheet} onclick={exportKit}>
            {kitBusy ? 'Packing Kit…' : 'Export Polish Kit'}
          </button>
        </div>
        <input
          class="note"
          aria-label="AI Polish style note"
          type="text"
          placeholder="Optional style note (e.g. painterly brushwork, bold ink)"
          bind:value={styleNote}
          disabled={!activeSource || !!polishBusy}
        />

        {#if !activeSource}
          <p class="reason">Connect an Image AI server in Model Setup to run live AI Polish (or export a Polish Kit ZIP).</p>
          <div class="bar">
            <button type="button" disabled>Lock Hero</button>
            <button type="button" disabled>Polish {activeDirection}</button>
          </div>
        {:else}
          <div class="bar">
            <button type="button" disabled={!!polishBusy} onclick={() => runHero(false)}>
              {heroRawUrl ? 'Regenerate Hero' : 'Lock Hero'}
            </button>
            {#if heroRawUrl}
              <button type="button" disabled={!!polishBusy} onclick={() => runHero(true)}>Reroll Hero</button>
              <button type="button" disabled={!!polishBusy} onclick={() => runDirections([activeDirection], hasPolishedForDirection)}>
                {hasPolishedForDirection ? `Reroll ${activeDirection}` : `Polish ${activeDirection}`}
              </button>
              <button type="button" disabled={!!polishBusy} onclick={() => runDirections([...meta.directionOrder], false)}>
                Polish all ({meta.directionOrder.length})
              </button>
            {/if}
            {#if polishBusy}
              <button type="button" onclick={cancelPolish}>Cancel</button>
            {/if}
          </div>
          {#if polishBusy}<p role="status">{polishBusy}</p>{/if}
          {#if heroCleanUrl}
            <div class="hero-row">
              <img class="hero-thumb" src={heroCleanUrl} alt="Locked AI hero reference" />
              <div class="bar">
                {#if polishedCount > 0}
                  <button type="button" aria-pressed={showPolished} onclick={() => (showPolished = !showPolished)}>
                    {showPolished ? 'Showing: AI Polished' : 'Showing: Original'}
                  </button>
                  <button type="button" disabled={!!polishBusy} onclick={clearPolish}>Clear polish</button>
                {/if}
              </div>
            </div>
          {/if}
        {/if}
      </div>
    {/if}

    <footer>
      <small>
        {meta.renderer === 'puppet' ? '2D puppet' : 'Flat from 3D'}{showingPolished ? ' + AI' : ''} · {frame.durationMs} ms/frame
      </small>
      <button type="button" class="export" disabled={saving} onclick={save}>Export sprite ZIP</button>
    </footer>
  {:else if !error}
    <p role="status">Baking {clip} · {completed} / 8</p>
  {/if}
</section>

<style>
  section {
    position: absolute;
    inset: 0;
    z-index: 12;
    overflow: auto;
    background: var(--sunken, #111521);
    color: var(--paper, #eee);
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    font-size: 0.85rem;
    touch-action: pan-y;
  }
  section > * {
    flex-shrink: 0;
  }
  header,
  footer,
  .bar,
  .proof,
  .hero-row {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
    justify-content: center;
  }
  header,
  footer {
    justify-content: space-between;
  }
  small,
  output,
  .reason {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .reason {
    margin: 0;
    font-size: 0.78rem;
    text-align: center;
  }
  .proof {
    background: #202535;
    color: #c3cde3;
    border-radius: 8px;
    flex-grow: 1;
    gap: 0.75rem;
    padding: 0.45rem 0;
  }
  .light {
    background: #dee3eb;
    color: #424c61;
  }
  .polish {
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }
  .polish label {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.78rem;
    color: var(--muted);
  }
  .polish input[type='number'] {
    width: 5.5rem;
  }
  .note {
    width: 100%;
    box-sizing: border-box;
  }
  .hero-thumb {
    height: 64px;
    width: auto;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: #202535;
  }
  canvas {
    display: block;
    image-rendering: auto;
  }
  canvas.pixel {
    image-rendering: pixelated;
  }
  figure {
    margin: 0;
    text-align: center;
    font-size: 0.72rem;
  }
  button,
  select,
  input {
    border-radius: 6px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: inherit;
    padding: 0.36rem 0.52rem;
    font: inherit;
    cursor: pointer;
  }
  input[type='text'],
  input[type='number'] {
    cursor: text;
  }
  button:disabled,
  select:disabled,
  input:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  button:hover:not(:disabled),
  button[aria-pressed='true'] {
    color: var(--sodium);
    border-color: var(--sodium);
  }
  .export {
    background: var(--sodium);
    color: #211c15;
    font-weight: 700;
  }
  .export:hover:not(:disabled) {
    color: #000;
  }
</style>
