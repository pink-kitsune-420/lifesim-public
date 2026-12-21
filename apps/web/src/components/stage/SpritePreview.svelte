<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { angleSetsFor } from '../../lib/presentation/modes';
  import { MAX_SPRITE_LOOP_CACHE_BYTES, SpriteLoopCache, spriteKey, type SpriteDirection, type SpriteRequest } from '../../lib/rig2d/sprite-loop';
  import { bakeSpriteLoop, spriteZip, type SpriteSheet } from '../../lib/rig2d/bake-sprite-loop';

  let {
    palette,
    style,
    makeup,
    expression,
    name,
    close,
    download,
  }: Omit<SpriteRequest, 'clip' | 'treatment' | 'angleSet'> & {
    close: () => void;
    download: (blob: Blob, filename: string) => void;
  } = $props();

  const cache = new SpriteLoopCache<SpriteSheet>(MAX_SPRITE_LOOP_CACHE_BYTES, (evicted) => {
    evicted.canvas.width = 0;
    evicted.canvas.height = 0;
  });

  let angleSet = $state('top-down-8');
  let clip = $state<SpriteRequest['clip']>('walk');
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

  const request = $derived({ palette, style, makeup, expression, name, angleSet, clip, treatment });
  const key = $derived(spriteKey(request));
  const meta = $derived(sheet?.meta);
  const pixelArt = $derived(treatment !== 'standard');
  const zoom = $derived(treatment === 'standard' ? 2 : 3);
  const row = $derived.by(() => {
    if (!meta) return 0;
    const found = meta.directionOrder.indexOf(direction);
    return found >= 0 ? found : 0;
  });
  const frame = $derived(meta?.frames[row * meta.frameCount + index]);

  $effect(() => {
    if (!meta) return;
    if (!meta.directionOrder.includes(direction) && meta.directionOrder[0]) {
      direction = meta.directionOrder[0];
    }
  });

  $effect(() => {
    // Track the character by value, even if Studio replaces its props every tick.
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

  onDestroy(() => cache.clear());

  function step(delta: number) {
    if (meta) index = (index + delta + meta.frameCount) % meta.frameCount;
  }

  $effect(() => {
    if (!playing || !meta) return;
    const timer = setInterval(() => step(1), meta.durationMs / meta.frameCount);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (!sheet || !frame || !tile || !large) return;
    const { x, y, width, height } = frame;
    const tctx = tile.getContext('2d')!;
    tctx.imageSmoothingEnabled = false;
    tctx.clearRect(0, 0, tile.width, tile.height);
    tctx.drawImage(sheet.canvas, x, y, width, height, 0, 0, tile.width, tile.height);

    const lctx = large.getContext('2d')!;
    lctx.imageSmoothingEnabled = !pixelArt;
    lctx.imageSmoothingQuality = 'high';
    lctx.clearRect(0, 0, large.width, large.height);
    lctx.drawImage(sheet.canvas, x, y, width, height, 0, 0, large.width, large.height);
  });

  async function save() {
    if (!sheet) return;
    const source = sheet;
    saving = true;
    try {
      const blob = await spriteZip(source);
      if (sheet === source) {
        download(blob, `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${angleSet}-${clip}-${treatment}.zip`);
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
        <button type="button" aria-pressed={frame.direction === facing} onclick={() => (direction = facing)}>{facing}</button>
      {/each}
    </div>
    <div class="bar">
      <button type="button" aria-label="Previous sprite frame" onclick={() => ((playing = false), step(-1))}>◀</button>
      <button type="button" onclick={() => (playing = !playing)}>{playing ? 'Pause' : 'Play'}</button>
      <button type="button" aria-label="Next sprite frame" onclick={() => ((playing = false), step(1))}>▶</button>
      <output>{index + 1} / {meta.frameCount}</output>
      <button type="button" onclick={() => (light = !light)}>{light ? 'Dark' : 'Light'} background</button>
    </div>
    <footer>
      <small>{meta.renderer === 'puppet' ? '2D puppet' : 'Flat from 3D'} · {frame.durationMs} ms/frame</small>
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
  .proof {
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
  output {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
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
  select {
    border-radius: 6px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: inherit;
    padding: 0.4rem 0.55rem;
    font: inherit;
    cursor: pointer;
  }
  button:hover,
  button[aria-pressed='true'] {
    color: var(--sodium);
    border-color: var(--sodium);
  }
  .export {
    background: var(--sodium);
    color: #211c15;
    font-weight: 700;
  }
  .export:hover {
    color: #000;
  }
</style>
