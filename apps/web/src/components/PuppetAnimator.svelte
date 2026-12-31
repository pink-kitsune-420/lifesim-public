<script lang="ts">
  import { onDestroy } from 'svelte';
  import { BUILTIN_POSES, type ArtStylePreset, type CharacterDesign, type ChibiLook, type RigPalette } from '@lifesim/bundled';
  import type { ModelShape } from '@lifesim/images';
  import {
    PUPPET_EASINGS,
    PUPPET_PRESETS,
    newKey,
    totalFrames,
    canWear,
    clipsFor,
    samplePuppet,
    drawFrame,
    recordPuppet,
    exportFrames,
    expressions,
    visemes,
    type PuppetBackdropMode,
    type PuppetKey,
    type PuppetLookConfig,
    type PuppetLookMode,
    type Timeline,
  } from '../lib/scene2d/puppet-timeline';
  import { download } from '../lib/scene2d/export';
  import { decode } from '../lib/scene2d/renderer';
  import { slugifyExportName } from '../lib/export/scene-exporter';
  import {
    inspectPuppetLayers,
    puppetPsd,
    puppetCutout,
    type InspectedPuppetLayer,
    type PuppetExportOptions,
  } from '../lib/export/puppet-2d-exporter';
  import type { VectorParts } from '../lib/rig2d/vector-parts';

  let {
    palette,
    style,
    canvas,
    name = 'Puppet',
    keys = $bindable(),
    initialLook = 'auto',
    shape,
    parts,
    regularDesign = null,
    chibiLook = null,
    sceneBackdropSrc = null,
  }: {
    palette: RigPalette;
    style: ArtStylePreset;
    canvas: HTMLCanvasElement | undefined;
    name?: string;
    keys: PuppetKey[];
    initialLook?: PuppetLookMode;
    shape?: ModelShape;
    parts?: VectorParts;
    regularDesign?: CharacterDesign | null;
    chibiLook?: ChibiLook | null;
    sceneBackdropSrc?: string | null;
  } = $props();

  let fps = $state(30),
    loop = $state(true),
    transparent = $state(true),
    playing = $state(false),
    frame = $state(0);
  // Seed initial look mode from caller (e.g. Scene Studio layer mode) once on mount; allow user override afterwards.
  const startLook = () => initialLook;
  let lookMode = $state<PuppetLookMode>(startLook());
  let presetId = $state(PUPPET_PRESETS[0]!.id);
  let backdrop = $state<PuppetBackdropMode>('studio');
  let backdropImage = $state.raw<HTMLImageElement | null>(null);
  let onionSkin = $state(false);
  let showBones = $state(false);
  let exportScale = $state<1 | 2>(1);
  let wholeLimbs = $state(false);
  let bakeAnimation = $state(true);

  let inspectorOpen = $state(false);
  let inspectedLayers = $state.raw<InspectedPuppetLayer[]>([]);
  let hiddenParts = $state<string[]>([]);

  let busy = $state(false),
    message = $state(''),
    abort: AbortController | undefined;

  const lookConfig: PuppetLookConfig = $derived({ lookMode, shape, parts, regularDesign, chibiLook });
  const count = $derived(totalFrames(keys));
  const current = $derived(samplePuppet(keys, Math.min(frame, count - 1), loop, palette, style, lookConfig));
  const index = $derived(current.index);
  const selected = $derived(keys[index]!);
  const settings: Timeline = $derived({ keys, loop, palette, style, transparent, fps, look: lookConfig });
  const mods = $derived(clipsFor(current.primary.palette));
  const available = $derived(canWear(palette));
  const hiddenSet = $derived(new Set(hiddenParts));

  $effect(() => {
    if (!sceneBackdropSrc) {
      backdropImage = null;
      return;
    }
    let alive = true;
    decode(sceneBackdropSrc)
      .then((img) => {
        if (alive) backdropImage = img;
      })
      .catch(() => {
        if (alive) backdropImage = null;
      });
    return () => {
      alive = false;
    };
  });

  $effect(() => {
    // Paint preview with non-destructive studio backdrop unless user switches to Checker / Light / Scene.
    if (canvas) {
      drawFrame(canvas, { ...settings, transparent: false }, Math.min(frame, count - 1), {
        backdrop: backdrop === 'scene' && !backdropImage ? 'studio' : backdrop,
        backdropImage,
        onionSkin,
        showBones,
      });
    }
  });
  $effect(() => {
    if (frame >= count) frame = count - 1;
  });
  $effect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      if (frame + 1 < count) frame++;
      else if (loop) frame = 0;
      else playing = false;
    }, 1000 / fps);
    return () => clearInterval(timer);
  });

  function refreshInspector() {
    if (!inspectorOpen) return;
    inspectedLayers = inspectPuppetLayers(current.primary, current.style, frame / fps, { wholeLimbs });
  }
  $effect(() => {
    if (inspectorOpen) {
      // Re-inspect when look, pose, wear, limb mode, or playhead changes while open.
      void lookMode;
      void wholeLimbs;
      void index;
      void selected.wear;
      void selected.pose;
      void selected.yaw;
      inspectedLayers = inspectPuppetLayers(current.primary, current.style, frame / fps, { wholeLimbs });
    }
  });

  onDestroy(() => abort?.abort());

  function togglePartVisibility(layerName: string) {
    if (hiddenParts.includes(layerName)) hiddenParts = hiddenParts.filter((n) => n !== layerName);
    else hiddenParts = [...hiddenParts, layerName];
  }

  function applyPreset(id: string) {
    const preset = PUPPET_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    playing = false;
    presetId = id;
    keys.splice(0, keys.length, ...preset.keys());
    frame = 0;
  }

  function go(i: number) {
    playing = false;
    frame = totalFrames(keys.slice(0, i));
  }
  function change(kind: 'add' | 'duplicate' | 'delete' | 'left' | 'right') {
    const i = index;
    if (kind === 'delete') {
      if (keys.length < 2) return;
      keys.splice(i, 1);
      go(Math.min(i, keys.length - 1));
      return;
    }
    if (kind === 'add' || kind === 'duplicate') {
      keys.splice(i + 1, 0, kind === 'add' ? newKey() : { ...selected });
      go(i + 1);
      return;
    }
    const j = kind === 'left' ? i - 1 : i + 1;
    if (j < 0 || j >= keys.length) return;
    const [item] = keys.splice(i, 1);
    keys.splice(j, 0, item!);
    go(j);
  }
  const outputs = [
    ['video', 'WebM video'],
    ['frames', 'PNG frames'],
    ['sprite', 'Sprite sheet'],
    ['cutout', 'Cutout rig'],
    ['psd', 'Live2D PSD'],
  ] as const;
  async function save(kind: (typeof outputs)[number][0]) {
    playing = false;
    busy = true;
    abort = new AbortController();
    message = 'Preparing export…';
    const progress = (i: number) => (message = 'Rendering ' + i + ' of ' + count);
    const slug = slugifyExportName(name);
    try {
      const shot = current.primary;
      const snapKeys = $state.snapshot(keys);
      const s: Timeline = { ...settings, keys: snapKeys };
      const expOpts: PuppetExportOptions = {
        scale: exportScale,
        wholeLimbs,
        bakeAnimation,
        timeline: s,
        hiddenParts: hiddenSet,
      };
      const signal = abort.signal;
      const file =
        kind === 'psd'
          ? puppetPsd(shot, current.style, frame / fps, expOpts)
          : kind === 'cutout'
            ? await puppetCutout(shot, current.style, frame / fps, expOpts)
            : kind === 'video'
              ? await recordPuppet(s, signal, progress)
              : await exportFrames(s, kind === 'sprite', signal, progress);
      signal.throwIfAborted();
      const filename =
        slug + { psd: '-live2d.psd', cutout: '-2d-cutout-rig.zip', video: '.webm', frames: '-frames.zip', sprite: '-sprites.zip' }[kind];
      download(file, filename);
      message = 'Saved ' + filename;
    } catch (e) {
      message = abort?.signal.aborted ? 'Export canceled.' : String(e);
    } finally {
      busy = false;
      abort = undefined;
    }
  }
</script>

<section class="animator" aria-label="2D Puppet Animator" data-testid="puppet-tools">
  <div class="row"><strong>2D Puppet Animator</strong><output>{frame + 1} / {count} · {(count / fps).toFixed(2)} s</output></div>
  <fieldset disabled={busy}>
    <div class="fields compact">
      <label>
        Puppet look<select aria-label="Puppet look" bind:value={lookMode}>
          <option value="auto">Auto (Active Look)</option>
          <option value="ink">Illustrated · Ink</option>
          <option value="cel">Illustrated · Cel</option>
          <option value="paint">Illustrated · Painted</option>
          <option value="paper">Cut Paper</option>
          <option value="pixel">Pixel Art</option>
          <option value="chibi-rounded">Chibi A · Rounded</option>
          <option value="chibi-compact">Chibi B · Compact</option>
          {#if chibiLook}<option value="chibi-saved">Chibi · {chibiLook.label}</option>{/if}
        </select>
      </label>
      <label>
        Motion preset<select aria-label="Motion preset" value={presetId} onchange={(e) => applyPreset(e.currentTarget.value)}>
          {#each PUPPET_PRESETS as preset}<option value={preset.id}>{preset.label}</option>{/each}
        </select>
      </label>
    </div>

    <div class="row transport">
      <button
        class="primary"
        onclick={() => {
          if (!playing && frame === count - 1) frame = 0;
          playing = !playing;
        }}
      >
        {playing ? 'Pause' : 'Play'}
      </button>
      <label><input type="checkbox" bind:checked={loop} />Loop</label>
      <select aria-label="Frames per second" bind:value={fps}>
        {#each [24, 30, 60] as rate}<option value={rate}>{rate} fps</option>{/each}
      </select>
    </div>

    <div class="row stage-opts">
      <select aria-label="Stage backdrop" bind:value={backdrop}>
        <option value="studio">Backdrop · Studio</option>
        <option value="checker">Backdrop · Checker</option>
        <option value="light">Backdrop · Light</option>
        {#if sceneBackdropSrc}<option value="scene">Backdrop · Scene Studio</option>{/if}
      </select>
      <label class="tick"><input type="checkbox" bind:checked={onionSkin} />Onion skin</label>
      <label class="tick"><input type="checkbox" bind:checked={showBones} />Bones</label>
    </div>

    <input type="range" min="0" max={count - 1} step="1" aria-label="Puppet playhead" bind:value={frame} oninput={() => (playing = false)} />
    <div class="strip" aria-label="Keyframes">
      {#each keys as key, i}
        <button class:chosen={index === i} aria-pressed={index === i} style:flex-grow={key.frames} onclick={() => go(i)} title={key.pose}>
          {i + 1} <small>{key.frames}f</small>
        </button>
      {/each}
    </div>
    <div class="row edits">
      <button onclick={() => change('add')}>+ Key</button>
      <button onclick={() => change('duplicate')}>Duplicate</button>
      <button disabled={keys.length === 1} onclick={() => change('delete')}>Delete</button>
      <button aria-label="Move key earlier" disabled={index === 0} onclick={() => change('left')}>←</button>
      <button aria-label="Move key later" disabled={index === keys.length - 1} onclick={() => change('right')}>→</button>
    </div>
    <h3>Keyframe {index + 1}</h3>
    <div class="fields">
      <label>
        Pose or clip<select bind:value={selected.pose}>
          {#each Object.keys(BUILTIN_POSES) as pose}<option value={pose}>{pose.replaceAll('-', ' ')}</option>{/each}
          {#each mods as mod}<option value={'mod:' + mod.id}>{mod.label}</option>{/each}
        </select>
      </label>
      <label>Duration · {selected.frames} frames<input type="range" min="1" max="120" bind:value={selected.frames} /></label>
      <label>Yaw · {selected.yaw}°<input type="range" min="-180" max="180" bind:value={selected.yaw} /></label>
      <label>Pitch · {selected.pitch}°<input type="range" min="-70" max="35" bind:value={selected.pitch} /></label>
      <label>
        Expression<select bind:value={selected.face}>
          {#each Object.keys(expressions) as face}<option>{face}</option>{/each}
        </select>
      </label>
      <label>
        Viseme<select bind:value={selected.mouth}>
          {#each Object.keys(visemes) as mouth}<option>{mouth}</option>{/each}
        </select>
      </label>
      <label>
        Wear mode<select bind:value={selected.wear}>
          <option value="clothed">Outfit</option><option value="basewear">Basewear</option>{#if available}<option value="uncensored">
              Figure (18+)
            </option>{/if}
        </select>
      </label>
      <label>
        Easing<select
          aria-label="Easing"
          value={selected.easing ?? 'smooth'}
          onchange={(e) => (selected.easing = e.currentTarget.value as PuppetKey['easing'])}
        >
          {#each PUPPET_EASINGS as ease}<option value={ease}>{ease.replace('-', ' ')}</option>{/each}
        </select>
      </label>
      <label class="tick"><input type="checkbox" bind:checked={selected.pair} />Two actors</label>
    </div>

    <h3>Export motion</h3>
    <label class="tick"><input type="checkbox" bind:checked={transparent} />Transparent background</label>
    <div class="row exports">
      {#each outputs.slice(0, 3) as [id, title]}<button
          data-testid={'puppet-' + id}
          disabled={id === 'video' && typeof MediaRecorder === 'undefined'}
          onclick={() => save(id)}
        >
          {title}
        </button>{/each}
    </div>

    <h3>Export primary actor · current frame</h3>
    <div class="fields compact">
      <label>
        Resolution<select aria-label="Export resolution" bind:value={exportScale}>
          <option value={1}>1× (768×1024)</option>
          <option value={2}>2× Hi-Res (1536×2048)</option>
        </select>
      </label>
      <div class="stack-checks">
        <label class="tick"><input type="checkbox" bind:checked={wholeLimbs} />Whole limbs</label>
        <label class="tick"><input type="checkbox" bind:checked={bakeAnimation} />Bake motion</label>
      </div>
    </div>
    <div class="row exports">
      {#each outputs.slice(3) as [id, title]}<button data-testid={'puppet-' + id} onclick={() => save(id)}>{title}</button>{/each}
    </div>

    <details
      class="inspector"
      data-testid="puppet-layer-inspector"
      ontoggle={(e) => {
        inspectorOpen = e.currentTarget.open;
        if (inspectorOpen) refreshInspector();
      }}
    >
      <summary>
        Layer Inspector <span>{inspectorOpen ? `${inspectedLayers.length} layers` : 'Preview cutout stack'}</span>
      </summary>
      {#if inspectorOpen}
        <div class="layer-list">
          {#each inspectedLayers as layer (layer.name)}
            {@const visible = !hiddenSet.has(layer.name)}
            <label class="layer-row" class:dim={!visible}>
              <input type="checkbox" checked={visible} onchange={() => togglePartVisibility(layer.name)} />
              <span class="thumb checker-mini"><img src={layer.previewUrl} alt="" /></span>
              <span class="layer-meta">
                <strong>{layer.name}</strong>
                <small>{layer.group} · {layer.width}×{layer.height}</small>
              </span>
            </label>
          {/each}
        </div>
      {/if}
    </details>
  </fieldset>
  {#if busy}<button onclick={() => abort?.abort()}>Cancel export</button>{/if}
  <div role="status">{message}</div>
</section>

<style>
  .animator {
    --accent: var(--sodium, #ffb64d);
    display: grid;
    gap: 0.7rem;
    padding: 1rem;
    color: var(--paper, #f6f3ed);
    min-width: 0;
    font-size: 0.83rem;
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
    display: grid;
    gap: 0.62rem;
    grid-template-columns: minmax(0, 1fr);
  }
  .row,
  .strip,
  .tick,
  .transport label {
    display: flex;
    gap: 0.35rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .animator label.tick,
  .animator .transport label {
    display: flex;
    flex-direction: row;
    gap: 0.35rem;
    align-items: center;
  }
  .row {
    justify-content: space-between;
  }
  .stage-opts {
    justify-content: flex-start;
    gap: 0.6rem;
  }
  .stage-opts select {
    flex: 1 1 150px;
    width: auto;
  }
  .stack-checks {
    display: grid;
    gap: 0.25rem;
    align-content: center;
  }
  .strip {
    overflow: auto;
    flex-wrap: nowrap;
    padding: 0.2rem 0;
  }
  button,
  select {
    min-width: 0;
    min-height: 36px;
    color: inherit;
    background: #252c3b;
    border: 1px solid #485265;
    border-radius: 0.55rem;
    font: inherit;
    padding: 0.35rem 0.55rem;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  button:enabled:hover,
  button.chosen {
    border-color: var(--accent);
    color: var(--accent);
  }
  .primary,
  .primary:enabled:hover {
    background: var(--accent);
    color: #221805;
    font-weight: bold;
  }
  .strip button {
    min-width: 54px;
    border-radius: 0.35rem;
    border-bottom-width: 3px;
  }
  .strip .chosen {
    background: #453421;
  }
  .exports button {
    flex: 1 1 auto;
  }
  .edits button {
    flex: auto;
    padding-inline: 0.4rem;
  }
  select {
    width: 100%;
  }
  .animator .transport select {
    width: auto;
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.55rem;
  }
  .fields label:not(.tick) {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
  }
  input {
    accent-color: var(--accent);
  }
  input[type='range'] {
    width: 100%;
    min-width: 0;
    margin: 0;
    cursor: pointer;
  }
  input[type='checkbox'] {
    width: 18px;
    height: 18px;
  }
  h3 {
    font-size: 0.74rem;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    border-top: 1px solid #ffffff24;
    margin: 0.15rem 0 0;
    padding-top: 0.7rem;
  }
  details.inspector {
    border: 1px solid #485265;
    border-radius: 0.6rem;
    background: #1a202c;
    overflow: hidden;
  }
  details.inspector summary {
    cursor: pointer;
    padding: 0.55rem 0.75rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    font-weight: 600;
    list-style: none;
  }
  details.inspector summary::-webkit-details-marker {
    display: none;
  }
  details.inspector summary span {
    color: #c6cfdf;
    font-weight: 400;
    font-size: 0.78rem;
  }
  .layer-list {
    display: grid;
    gap: 0.35rem;
    max-height: 240px;
    overflow: auto;
    padding: 0.4rem 0.6rem 0.65rem;
    border-top: 1px solid #ffffff1c;
  }
  .animator details.inspector .layer-list label.layer-row {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 0.55rem;
    padding: 0.3rem 0.45rem;
    border-radius: 0.4rem;
    background: #232a38;
    cursor: pointer;
    min-width: 0;
  }
  .animator details.inspector .layer-list label.layer-row input[type='checkbox'] {
    flex: 0 0 18px;
    width: 18px;
    height: 18px;
    margin: 0;
  }
  .animator details.inspector .layer-list label.layer-row.dim {
    opacity: 0.48;
  }
  .animator details.inspector .layer-list label.layer-row > span.thumb {
    width: 34px;
    height: 34px;
    flex: 0 0 34px;
    border-radius: 0.3rem;
    border: 1px solid #ffffff24;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .checker-mini {
    background-color: #2b3140;
    background-image:
      linear-gradient(45deg, #3c4459 25%, transparent 25%), linear-gradient(-45deg, #3c4459 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #3c4459 75%), linear-gradient(-45deg, transparent 75%, #3c4459 75%);
    background-size: 10px 10px;
    background-position:
      0 0,
      0 5px,
      5px -5px,
      -5px 0;
  }
  .thumb img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
  }
  .animator details.inspector .layer-list label.layer-row > span.layer-meta {
    display: grid;
    flex: 1 1 auto;
    min-width: 0;
    line-height: 1.25;
  }
  .layer-meta strong {
    font-size: 0.8rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  output,
  small,
  [role='status'] {
    color: #c6cfdf;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  @media (max-width: 600px) {
    button,
    select {
      min-height: 42px;
    }
    .animator {
      padding: 0.75rem;
      font-size: 0.8rem;
    }
  }
</style>
