<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { AnatomyModExtension } from '@lifesim/bundled';
  import { useStudio } from '../lib/studio/session.svelte';
  import { readAppearance, legacyClip } from '../lib/studio/appearance';
  import { appendClip, curves, emptyTimeline, exportClip, trackIds, validSeconds, maxKeys, canTrack, type Curve } from '../lib/studio/timeline';
  let { extensions, onselect }: { extensions: AnatomyModExtension[]; onselect: () => void } = $props();
  const studio = useStudio();
  const track = studio.track;
  const line = $derived(track.line);
  const points = $derived(track.points);
  const settings = $derived(line.playback);
  const timing = $derived(track.timing);
  const at = $derived(track.at);
  const index = $derived(Math.min(points.length - 2, Math.floor(at)));
  const ids = $derived(trackIds(line));
  const changing = $derived(ids.filter((id) => new Set(points.map((p) => p.fields[id])).size > 1));
  const hasPrivate = $derived(ids.some((id) => studio.registry.get(id)?.private));
  let includePrivate = $state(false);
  let label = $state('');
  let filter = $state('');
  let changedOnly = $state(false);
  let note = $state('');
  let picker = $state<HTMLInputElement>();
  let request = 0;
  const rows = $derived(studio.registry.list(filter, { animatable: true }).filter((d) => canTrack(d) && (!changedOnly || changing.includes(d.id))));
  const seconds = (value: number) => Number(value.toFixed(2)) + ' s';
  const durations = [0.5, 1, 2, 4, 8, 15, 30, 60];
  const options = (n?: number) => [...new Set(n ? [...durations, n] : durations)].sort((a, b) => a - b);
  function stop() {
    if (track.preview === 'looks') track.finish();
  }
  onMount(() => {
    const suspend = () => {
      if (document.hidden) track.pause();
    };
    document.addEventListener('visibilitychange', suspend);
    return () => document.removeEventListener('visibilitychange', suspend);
  });
  onDestroy(() => {
    request++;
    stop();
  });
  function save(i?: number) {
    const name = label.trim() || (i === undefined ? 'Look ' + (points.length + 1) : points[i]!.label);
    track.save(name, i);
    label = '';
    note = i === undefined ? 'Saved ' + name + ' in this editor.' : 'Updated look ' + (i + 1);
  }
  function changeCurve(id: string, c: Curve) {
    const tracks = { ...settings.tracks };
    if (c === 'linear') delete tracks[id];
    else tracks[id] = c;
    track.settings({ ...settings, tracks }, true);
  }
  function download(legacy = false) {
    try {
      const data = legacy ? legacyClip(line, studio.registry, extensions, includePrivate) : exportClip(line, studio.registry, includePrivate);
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      if (blob.size > 128000) throw Error('The file exceeds 128 KB. Remove some keys before exporting.');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = legacy ? 'body-timeline.json' : 'appearance.timeline.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      note = legacy
        ? 'Exported proportions and eligible mod fields without clothing choices or custom timing.'
        : 'Exported ' + points.length + ' looks.';
    } catch (e) {
      note = e instanceof Error ? e.message : 'Could not export this timeline.';
    }
  }
  async function load() {
    const file = picker?.files?.[0];
    if (!file || !picker) return;
    picker.value = '';
    const serial = ++request,
      before = line,
      registry = studio.registry;
    try {
      if (file.size > 128000) throw Error('This file is too large.');
      const data = JSON.parse(await file.text());
      if (serial !== request) return;
      if (before !== track.line || registry !== studio.registry) throw Error('The editor changed during import. Open the file again.');
      const incoming = readAppearance(data, registry, extensions);
      const next = appendClip(line, incoming, data.version === 1);
      track.change('Import timeline', next);
      note = 'Added ' + incoming.points.length + ' looks. Select one to try it.';
    } catch (e) {
      if (serial === request) note = e instanceof SyntaxError ? 'Could not read this JSON file.' : String(e);
    }
  }
</script>

<details
  data-section="timeline"
  ontoggle={(e) => {
    if (!e.currentTarget.open) stop();
  }}
>
  <summary>Transition timeline <span>{points.length ? points.length + ' saved' : 'Try a sequence'}</span></summary>
  {#if !track.available}
    <p>Enable the original providers to play or export these looks.</p>
  {:else}
    <div class="line">
      <input type="text" aria-label="Look name" placeholder="Name this look" maxlength="48" bind:value={label} />
      <button class="save" type="button" disabled={points.length >= maxKeys || !!track.preview} onclick={() => save()}>Save look</button>
    </div>
    {#if points.length >= maxKeys}<p>Remove a look to add another.</p>{/if}
    {#if points.length < 2}
      <p>Save two looks to animate proportions, outfits, hair and supported mod controls. Identity and pronouns stay independent.</p>
    {:else}
      <section class="deck" aria-label="Appearance playback">
        <div class="line"><strong>Blend looks</strong><output>{seconds(timing.time(at))} / {seconds(timing.total)}</output></div>
        <div class="ruler">
          <div class="marks" aria-hidden="true">
            {#each timing.starts as start, i}<i class:active={at === i} style:left={(start / timing.total) * 100 + '%'}></i>{/each}
          </div>
          <input
            type="range"
            aria-label="Blend looks"
            min="0"
            step={timing.total > 50 ? 0.1 : 1}
            max={(points.length - 1) * 100}
            value={Number(((timing.time(at) / timing.total) * (points.length - 1) * 100).toFixed(timing.total > 50 ? 1 : 0))}
            aria-valuetext={seconds(timing.time(at)) + ' of ' + seconds(timing.total)}
            onpointerdown={(e) => studio.begin('timeline', e)}
            oninput={(e) => {
              onselect();
              track.show(timing.position((e.currentTarget.valueAsNumber / ((points.length - 1) * 100)) * timing.total));
            }}
          />
        </div>
        <div class="route"><span>{points[index]?.label}</span> → <span>{points[index + 1]?.label}</span></div>
        <div class="files transport">
          <button type="button" aria-pressed={track.playing === -1} onclick={() => track.play(-1)}>◀ Reverse</button>
          <button type="button" disabled={!track.playing} onclick={track.pause}>Pause timeline</button>
          <button type="button" aria-pressed={track.playing === 1} onclick={() => track.play(1)}>Play ▶</button>
        </div>
        {#if track.preview}
          <div class="files preview">
            <button type="button" onclick={() => track.finish(true)}>Keep frame</button><button type="button" onclick={() => track.finish()}>
              Revert preview
            </button>
          </div>
          <p>Preview only. Keep a frame for one undoable edit or press Escape to return.</p>
        {/if}
        <div class="line">
          <label>
            Seconds per step <select
              value={settings.seconds}
              onchange={(e) => track.settings({ ...settings, seconds: Number(e.currentTarget.value) })}
            >
              {#each options(settings.seconds) as n}<option value={n}>{n}</option>{/each}
            </select>
          </label>
          <label>
            <input type="checkbox" checked={settings.loop} onchange={(e) => track.settings({ ...settings, loop: e.currentTarget.checked })} /> Loop
          </label>
        </div>
      </section>
    {/if}
    {#each points as point, i}
      <div class="point" class:selected={at === i}>
        <div class="line">
          <button
            class="name"
            type="button"
            aria-pressed={at === i}
            onclick={() => {
              onselect();
              track.show(i);
            }}
          >
            {i + 1} · {point.label}
          </button>
          <small>{seconds(timing.starts[i]!)}</small>
          <button type="button" aria-label={'Move earlier ' + point.label} disabled={!i} onclick={() => track.move(i, -1)}>↑</button>
          <button type="button" aria-label={'Move later ' + point.label} disabled={i === points.length - 1} onclick={() => track.move(i, 1)}>
            ↓
          </button>
        </div>
        <div class="files">
          {#if i < points.length - 1}
            <select
              aria-label={'Transition after ' + point.label}
              value={point.seconds ?? 0}
              onchange={(e) => {
                const v = Number(e.currentTarget.value);
                track.update(i, { ...point, seconds: validSeconds(v) ? v : undefined }, 'Time transition');
              }}
            >
              <option value={0}>Default · {seconds(settings.seconds)}</option>
              {#each options(point.seconds) as n}<option value={n}>{seconds(n)}</option>{/each}
            </select>
          {/if}
          <button
            type="button"
            aria-label={'Update ' + point.label}
            title="Replace with the current appearance and optional new name"
            disabled={!!track.preview}
            onclick={() => save(i)}
          >
            Update
          </button>
          <button type="button" aria-label={'Duplicate ' + point.label} disabled={points.length >= maxKeys} onclick={() => track.duplicate(i)}>
            Duplicate
          </button>
          <button type="button" aria-label={'Remove ' + point.label} onclick={() => track.remove(i)}>×</button>
        </div>
      </div>
    {/each}
    {#if points.length > 1}
      <details class="tracks">
        <summary>Progression curves <span>{changing.length} changing</span></summary>
        <p>Numbers follow their curve. Choices switch halfway. Step at end waits for the next key. Keep current leaves the property untouched.</p>
        <input type="search" aria-label="Filter progression controls" placeholder="Find a characteristic" bind:value={filter} />
        <label><input type="checkbox" bind:checked={changedOnly} /> Changing tracks only</label>
        {#each rows as d (d.id)}
          <label class="line">
            {d.label}
            <select
              aria-label={d.label + ' progression'}
              value={settings.tracks[d.id] ?? 'linear'}
              onchange={(e) => changeCurve(d.id, e.currentTarget.value as Curve)}
            >
              {#each Object.entries(curves) as [id, text]}<option value={id}>{text}</option>{/each}
            </select>
          </label>
        {/each}
      </details>
    {/if}
    <div class="files">
      {#if points.length}<button type="button" onclick={() => download()}>Save timeline JSON</button>{/if}
      <button type="button" onclick={() => picker?.click()}>Open timeline JSON</button>
      <input type="file" accept=".json,application/json" bind:this={picker} hidden onchange={load} />
    </div>
    <p>Opening a file appends its looks. Exported files include labels. Avoid personal names.</p>
    {#if hasPrivate}<label><input type="checkbox" bind:checked={includePrivate} /> Include private mod tracks in the download</label>{/if}
    {#if points.length}
      <details>
        <summary>Older editors</summary>
        <p>Version 2 omits named Base choices and per-step timing. It needs all original body dimensions.</p>
        <button type="button" onclick={() => download(true)}>Export proportions v2</button>
      </details>
    {/if}
  {/if}
  {#if points.length}<button
      type="button"
      onclick={() => {
        track.change('Clear timeline', emptyTimeline(), 0);
        note = '';
        includePrivate = false;
      }}
    >
      Clear timeline
    </button>{/if}
  <details>
    <summary>Private notes <span>Optional</span></summary>
    <p>These notes stay here until the panel closes. They never enter a look, save or shared file.</p>
    <textarea aria-label="Private notes" rows="3" autocomplete="off" spellcheck="false"></textarea>
  </details>
  {#if note}<p role="status">{note}</p>{/if}
</details>

<style>
  details {
    min-width: 0;
    border-top: 1px solid #899ab444;
    padding-top: 0.5rem;
  }
  details > * + * {
    margin-top: 0.55rem;
  }
  summary,
  .line,
  .route {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.42rem;
  }
  summary {
    font-weight: 650;
    min-height: 30px;
    cursor: pointer;
  }
  summary::before {
    content: '▸';
  }
  details[open] > summary::before {
    content: '▾';
  }
  summary span {
    margin-left: auto;
  }
  summary span,
  small,
  p {
    font-size: 0.76rem;
    line-height: 1.42;
    color: #c2cde0;
  }
  p {
    margin-bottom: 0;
  }
  button,
  input,
  textarea,
  select {
    font: inherit;
    min-width: 0;
    box-sizing: border-box;
  }
  button,
  input[type='text'],
  input[type='search'],
  textarea,
  select {
    background: #141c2a;
    color: #f5f7ff;
    border: 1px solid #899ab46b;
    border-radius: 6px;
    padding: 0.42rem;
    min-height: 33px;
    max-width: 100%;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  button:focus-visible,
  button:hover:enabled,
  select:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent, #ffb54c);
    outline-offset: 1px;
  }
  .name,
  input[type='text'] {
    flex: 1;
  }
  .name {
    text-align: left;
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  input[type='search'],
  input[type='range'],
  textarea {
    width: 100%;
  }
  input {
    accent-color: var(--accent, #ffb54c);
  }
  .files {
    display: flex;
    flex-wrap: wrap;
    gap: 0.33rem;
  }
  .transport button {
    flex: auto;
  }
  .point,
  .deck {
    border: 1px solid #859abe55;
    border-radius: 10px;
    padding: 0.55rem;
    display: grid;
    gap: 0.46rem;
    background: #151f30;
  }
  .point.selected {
    border-color: var(--accent, #ffb54c);
  }
  .deck {
    background: linear-gradient(130deg, #192836, #172031);
  }
  .route {
    font-size: 0.76rem;
    color: #c4d5ed;
  }
  .route span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button[aria-pressed='true'],
  button.save {
    background: var(--accent, #ffb54c);
    color: #151b25;
    font-weight: 650;
  }
  output,
  .point small {
    font-variant-numeric: tabular-nums;
    color: #7ee7cc;
  }
  .preview button:first-child {
    background: #7ee7cc;
    color: #122125;
  }
  .ruler {
    margin: 0.42rem 0.45rem 0;
  }
  .ruler input {
    margin: 0 -0.45rem;
    width: calc(100% + 0.9rem);
    height: 24px;
    cursor: pointer;
  }
  .marks {
    position: relative;
    height: 0.4rem;
  }
  .marks i {
    position: absolute;
    background: #a7b8ce;
    width: 7px;
    height: 7px;
    transform: translateX(-50%) rotate(45deg);
  }
  .marks .active {
    background: var(--accent, #ffb54c);
  }
  input[type='checkbox'] {
    min-height: 0;
    width: 1rem;
    height: 1rem;
    vertical-align: middle;
    accent-color: var(--accent, #ffb54c);
  }
  .tracks select {
    max-width: 48%;
  }
  @container (max-width:345px) {
    .point,
    .deck {
      padding: 0.4rem;
    }
    .files button,
    .files select {
      font-size: 0.75rem;
    }
    .transport button {
      padding: 0.35rem;
    }
  }
</style>
