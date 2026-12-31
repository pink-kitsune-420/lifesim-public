<script lang="ts">
  import { onDestroy } from 'svelte';
  import { BUILTIN_POSES, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
  import {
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
    type PuppetKey,
    type Timeline,
  } from '../lib/scene2d/puppet-timeline';
  import { download } from '../lib/scene2d/export';
  import { slugifyExportName } from '../lib/export/scene-exporter';
  import { puppetPsd, puppetCutout } from '../lib/export/puppet-2d-exporter';
  let {
    palette,
    style,
    canvas,
    name = 'Puppet',
    keys = $bindable(),
  }: { palette: RigPalette; style: ArtStylePreset; canvas: HTMLCanvasElement | undefined; name?: string; keys: PuppetKey[] } = $props();
  let fps = $state(30),
    loop = $state(true),
    transparent = $state(true),
    playing = $state(false),
    frame = $state(0);
  let busy = $state(false),
    message = $state(''),
    abort: AbortController | undefined;
  const count = $derived(totalFrames(keys));
  const current = $derived(samplePuppet(keys, Math.min(frame, count - 1), loop, palette));
  const index = $derived(current.index);
  const selected = $derived(keys[index]!);
  const settings: Timeline = $derived({ keys, loop, palette, style, transparent, fps });
  const mods = $derived(clipsFor(current.primary.palette));
  const available = $derived(canWear(palette));
  $effect(() => {
    if (canvas) drawFrame(canvas, settings, Math.min(frame, count - 1));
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
  onDestroy(() => abort?.abort());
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
      const s = { ...settings, keys: $state.snapshot(keys) };
      const signal = abort.signal;
      const file =
        kind === 'psd'
          ? puppetPsd(shot, style, frame / fps)
          : kind === 'cutout'
            ? await puppetCutout(shot, style, frame / fps)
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
    <div class="row exports">
      {#each outputs.slice(3) as [id, title]}<button data-testid={'puppet-' + id} onclick={() => save(id)}>{title}</button>{/each}
    </div>
  </fieldset>
  {#if busy}<button onclick={() => abort?.abort()}>Cancel export</button>{/if}
  <div role="status">{message}</div>
</section>

<style>
  .animator {
    --accent: var(--sodium, #ffb64d);
    display: grid;
    gap: 0.75rem;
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
    gap: 0.65rem;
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
  .strip {
    overflow: auto;
    flex-wrap: nowrap;
    padding: 0.25rem 0;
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
    padding: 0.38rem 0.58rem;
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
    min-width: 58px;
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
    gap: 0.65rem;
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
    margin: 0.2rem 0 0;
    padding-top: 0.8rem;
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
