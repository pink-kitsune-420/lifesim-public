<script lang="ts">
  import { fieldVisibility, type Predicate } from '../lib/studio/field-visibility';
  import { downloadJson } from '../lib/studio/download';
  import { appearancePreset } from '../lib/studio/appearance';
  import StudioControl from './StudioControl.svelte';
  import { tick, untrack } from 'svelte';
  import { useStudio } from '../lib/studio/session.svelte';
  import { profiling, report } from '../lib/studio/profile';
  const studio = useStudio();
  const view = studio.view;
  let searchBox: HTMLInputElement;
  let grid: HTMLDivElement;
  let preset = $state('');
  let feedback = $state('');
  let preview = $state<Record<string, string | boolean | number>>({});
  let selected = $state<string[]>([]);
  let stats = $state('');
  const categories = $derived(studio.groups.map((g) => g.name));
  const fieldVisibleMap = $derived.by(() => {
    const map = new Map<string, Predicate>();
    for (const ext of studio.extensions ?? []) {
      for (const f of ext.fields) {
        if (typeof f.visibleWhen === 'function') map.set(`${ext.id}:${f.key}`, f.visibleWhen);
      }
    }
    return map;
  });
  const visibilityByOwner = $derived.by(() => {
    const byOwner = new Map<string, ReturnType<typeof fieldVisibility>>();
    for (const ext of studio.extensions ?? []) {
      const out: Record<string, string | number | boolean> = {};
      const prefix = `${ext.id}:`;
      for (const [k, v] of Object.entries(studio.doc.current)) {
        if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
      }
      byOwner.set(ext.id, fieldVisibility(out));
    }
    return byOwner;
  });
  const controls = $derived.by(() => {
    // An ordinary drag does not change the results of a basic or advanced query.
    const doc = view.mode === 'Favorites' || view.mode === 'Recent' ? studio.doc : undefined;
    const readFn = (k: string) => studio.value(k);
    const ctx = { renderer: view.renderer };
    return studio.registry.list(view.search).filter((d) => {
      if (d.level === 'developer' || (view.category && view.category !== d.category)) return false;
      if (!studio.registry.visible(d.id, readFn, ctx)) return false;
      const vw = fieldVisibleMap.get(d.id);
      if (vw && visibilityByOwner.get(d.owner)?.(vw) === false) return false;
      if (view.mode === 'Modified') return studio.modified(d.id);
      if (view.mode === 'Favorites') return doc!.favorites.has(d.id);
      if (view.mode === 'Recent') return doc!.recent.includes(d.id);
      return !!view.search || !!view.category || view.mode === 'Advanced' || d.level === 'basic';
    });
  });
  // When a focused favorite, reset or provider disappears, leave focus on the
  // next control or on search. Never interrupt focus moved by the user.
  $effect.pre(() => {
    const ids = controls.map((d) => d.id);
    untrack(() => {
      const active = document.activeElement;
      if (!grid || !(active instanceof HTMLElement) || !grid.contains(active)) return;
      const row = active.closest<HTMLElement>('[data-property]');
      if (!row) return;
      const index = Array.from(grid.children).indexOf(row);
      void tick().then(() => {
        if (!grid?.isConnected || active.isConnected || document.activeElement !== document.body) return;
        const next = grid.children[Math.min(ids.length - 1, index)];
        const target = next?.querySelector<HTMLElement>('input:enabled,select:enabled,button:enabled') ?? searchBox;
        target.focus();
      });
    });
  });
  $effect(() => {
    if (view.category && !categories.includes(view.category)) view.category = '';
  });
  function clear() {
    readVersion++;
    selected = [];
    preview = {};
    feedback = '';
  }
  function exportPreset(filtered: boolean) {
    clear();
    const file = appearancePreset(studio, filtered ? controls.map((d) => d.id) : undefined);
    preset = JSON.stringify(file, null, 2);
    downloadJson('studio-appearance.json', preset);
    feedback = 'Exported ' + Object.keys(file.values).length + ' properties.';
  }
  let readVersion = 0;
  function chooseFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      clear();
      const current = ++readVersion;
      try {
        if (file.size > 128000) throw Error('Preset too large.');
        const content = await file.text();
        if (readVersion !== current) return;
        preset = content;
        inspect();
      } catch (e) {
        if (current === readVersion) feedback = String(e);
      }
    };
    input.click();
  }
  function inspect() {
    clear();
    try {
      if (preset.length > 128000) throw Error('Preset too large.');
      const result = studio.doc.inspect(JSON.parse(preset));
      preview = result.values;
      selected = Object.keys(preview);
      feedback = selected.length + ' available · ' + result.missing.length + ' unavailable or private';
    } catch (e) {
      feedback = e instanceof SyntaxError ? 'Invalid JSON' : String(e);
    }
  }
  const conflict = $derived.by(() => {
    if (!selected.length) return '';
    const patch = Object.fromEntries(selected.map((k) => [k, preview[k]]));
    try {
      studio.wardrobe.check(studio.value, (k) => patch[k] ?? studio.value(k), selected);
      return '';
    } catch (e) {
      return e instanceof Error ? e.message : 'Incompatible outfit';
    }
  });
  function diagnostics() {
    const d = studio.doc;
    const visible = (id: string) => !d.registry.get(id)?.private;
    stats = JSON.stringify(
      {
        revision: d.revision,
        registered: d.registry.list().length,
        owners: [...new Set(d.registry.list().map((x) => x.owner))],
        modified: d.modified.filter(visible),
        selection: [...d.selection].filter(visible),
        preview: d.previewIds.filter(visible),
        pending: !!d.pending,
        undo: d.history.undo,
        redo: d.history.redo,
        bytes: d.history.bytes,
        failures: d.failures,
        timings: report(),
      },
      null,
      2,
    );
  }
</script>

<div class="filters">
  <input
    data-studio-search
    bind:this={searchBox}
    aria-keyshortcuts="Control+k Meta+k"
    aria-label="Find a proportion"
    type="search"
    placeholder="Search properties or mods"
    bind:value={view.search}
  />
  <select aria-label="Show controls" bind:value={view.mode}>
    {#each ['Basic', 'Advanced', 'Modified', 'Favorites', 'Recent'] as m}<option>{m}</option>{/each}
  </select>
  <select aria-label="Property category" bind:value={view.category}>
    <option value="">All categories</option>
    {#each categories as c}<option>{c}</option>{/each}
  </select>
  {#if view.category}<button type="button" onclick={() => studio.run((d) => d.resetCategory(view.category))}>Reset {view.category}</button>{/if}
</div>
<div class="result-line">
  <strong>{view.category || (view.search ? 'Search results' : view.mode + ' controls')}</strong>
  <span role="status">{controls.length} {controls.length === 1 ? 'property' : 'properties'}</span>
  {#if view.search || view.category || view.mode !== 'Basic'}
    <button
      type="button"
      onclick={() => {
        view.search = '';
        view.mode = 'Basic';
        view.category = '';
        searchBox.focus();
      }}
    >
      Clear filters
    </button>
  {/if}
</div>
<div class="grid" bind:this={grid}>
  {#each controls as d (d.id)}
    <StudioControl id={d.id} />
  {:else}<small>No matching properties.</small>{/each}
</div>
<details data-section="presets">
  <summary>Appearance presets</summary>
  <p>Save public appearance fields. Review measurements before sharing. Private fields stay here.</p>
  <div class="filters">
    <button type="button" onclick={() => exportPreset(false)}>Export appearance</button>
    <button type="button" onclick={() => exportPreset(true)}>Export shown</button>
  </div>
  <textarea aria-label="Appearance preset JSON" rows="4" placeholder="Paste Studio preset JSON" bind:value={preset} oninput={clear}></textarea>
  <div class="filters">
    <button type="button" onclick={chooseFile}>Open preset JSON</button><button type="button" onclick={inspect}>Preview import</button>
  </div>
  <p role="status">{feedback}</p>
  {#if Object.keys(preview).length}
    <div class="filters">
      <button type="button" onclick={() => (selected = Object.keys(preview))}>Select all</button>
      <button type="button" onclick={() => (selected = [])}>Select none</button>
      <button
        type="button"
        disabled={!selected.length || !!conflict}
        onclick={() => {
          studio.run((d) => d.paste(JSON.parse(preset), selected));
          if (!studio.error) {
            clear();
            feedback = 'Applied selected properties.';
          }
        }}
      >
        Apply selected
      </button>
    </div>
    {#if conflict}<p role="alert">{conflict}</p>{/if}
    <div class="checklist">
      {#each Object.entries(preview) as [id, v]}
        {#if studio.registry.get(id)}
          <label><input type="checkbox" value={id} bind:group={selected} />{studio.registry.get(id)?.label} · {studio.value(id)} → {v}</label>
        {/if}
      {/each}
    </div>
  {/if}
</details>
{#if profiling}
  <details>
    <summary>Studio diagnostics</summary>
    <button type="button" onclick={diagnostics}>Refresh diagnostics</button>
    <pre>{stats}</pre>
  </details>
{/if}

<style>
  .result-line {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    flex-wrap: wrap;
    padding: 0.22rem 0;
  }
  .result-line strong {
    font-size: 0.94rem;
  }
  .result-line span {
    color: var(--muted);
    font-size: 0.76rem;
  }
  .result-line button {
    margin-left: auto;
    min-width: 0;
    font-size: 0.76rem;
    min-height: 2rem;
  }
  .grid :global(.property) {
    border-top: 1px solid var(--line);
    padding-top: 0.48rem;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.42rem;
    align-items: center;
  }
  .filters > * {
    flex: 1;
    min-width: min(100%, 8rem);
  }
  .filters input {
    flex-basis: 100%;
  }
  button,
  textarea,
  select,
  input[type='search'] {
    min-height: 34px;
    color: inherit;
    font: inherit;
    border: 1px solid #8795ac77;
    border-radius: 0.42rem;
    padding: 0.38rem;
    background: var(--sunken, #121a28);
    max-width: 100%;
  }
  .grid {
    display: grid;
    gap: 0.65rem 1rem;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 198px), 1fr));
  }
  details {
    border-top: 1px solid #8795ac60;
    padding-top: 0.55rem;
  }
  summary,
  button {
    cursor: pointer;
  }
  summary {
    font-weight: 600;
    min-height: 28px;
  }
  textarea {
    width: 100%;
    margin: 0.45rem 0;
  }
  .checklist {
    display: grid;
    max-height: 15rem;
    overflow: auto;
    margin-top: 0.6rem;
  }
  label {
    padding: 0.3rem;
  }
  pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
