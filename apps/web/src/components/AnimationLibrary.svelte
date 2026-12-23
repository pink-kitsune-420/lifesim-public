<script lang="ts">
  import { filterAnimationCatalog, type AnimationCategory, type AnimationCatalogEntry, type AnimationSourceKind } from '../lib/rig3d';

  let {
    entries,
    activeIds,
    onSelect,
    onHover = undefined,
    motionRhythm = $bindable(1),
    motionIntensity = $bindable(1),
    motionPhaseDeg = $bindable(0),
  }: {
    entries: readonly AnimationCatalogEntry[];
    activeIds: readonly string[];
    onSelect: (entry: AnimationCatalogEntry) => void;
    onHover?: (entry: AnimationCatalogEntry | null) => void;
    motionRhythm?: number;
    motionIntensity?: number;
    motionPhaseDeg?: number;
  } = $props();

  let query = $state('');
  let category = $state<'all' | AnimationCategory>('all');
  let source = $state<'all' | AnimationSourceKind>('all');
  let activeOnly = $state(false);

  const filtered = $derived.by(() => filterAnimationCatalog(entries, activeIds, { query, category, source, activeOnly }));
  const activeCount = $derived(entries.filter((entry) => activeIds.includes(entry.id)).length);

  // A filter change can unmount a card without firing mouseleave.
  let hoveredId = $state<string | null>(null);
  function preview(entry: AnimationCatalogEntry | null) {
    hoveredId = entry?.id ?? null;
    onHover?.(entry);
  }
  $effect(() => {
    if (hoveredId && !filtered.some((entry) => entry.id === hoveredId)) preview(null);
  });

  function clearFilters() {
    query = '';
    category = 'all';
    source = 'all';
    activeOnly = false;
  }
</script>

<div class="animation-library" data-testid="animation-library">
  <div class="library-intro">
    <div>
      <h3>Animation library</h3>
      <p>Preview built-in layers and registered add-on clips through one source-neutral catalog.</p>
    </div>
    <span class="layer-count">{activeCount} active {activeCount === 1 ? 'layer' : 'layers'}</span>
  </div>

  <div class="library-filters">
    <label class="search-field">
      <span>Search animations</span>
      <input type="search" aria-label="Search animations" placeholder="Name, tag, or provider…" bind:value={query} />
    </label>
    <label>
      <span>Category</span>
      <select aria-label="Animation category" bind:value={category}>
        <option value="all">All categories</option>
        <option value="body">Body</option>
        <option value="oral">Oral</option>
        <option value="prop">Prop</option>
        <option value="contact">Contact</option>
        <option value="foreplay">Close &amp; Expressive</option>
        <option value="activity">Dynamic &amp; Rhythm</option>
        <option value="aftercare">Rest &amp; Recovery</option>
      </select>
    </label>
    <label>
      <span>Source</span>
      <select aria-label="Animation source" bind:value={source}>
        <option value="all">All sources</option>
        <option value="builtin">Everyday &amp; Motion (LifeSim)</option>
        <option value="addon">Registered add-ons</option>
      </select>
    </label>
    <label class="active-filter">
      <input type="checkbox" aria-label="Active animations only" bind:checked={activeOnly} />
      <span>Active only</span>
    </label>
  </div>

  <div class="motion-tuning" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0.45rem;font-size:0.74rem;">
    <label>
      <span>Rhythm {motionRhythm.toFixed(2)}x</span>
      <input type="range" min={0.25} max={2.5} step={0.05} bind:value={motionRhythm} style="width:100%;" />
    </label>
    <label>
      <span>Intensity {Math.round(motionIntensity * 100)}%</span>
      <input type="range" min={0.3} max={1.8} step={0.05} bind:value={motionIntensity} style="width:100%;" />
    </label>
    <label>
      <span>Phase {Math.round(motionPhaseDeg)}°</span>
      <input type="range" min={0} max={360} step={15} bind:value={motionPhaseDeg} style="width:100%;" />
    </label>
  </div>

  <div class="results-meta" aria-live="polite">
    Showing {filtered.length} of {entries.length} animations
    {#if query || category !== 'all' || source !== 'all' || activeOnly}
      <button type="button" onclick={clearFilters}>Clear filters</button>
    {/if}
  </div>

  {#if filtered.length > 0}
    <div class="animation-grid">
      {#each filtered as entry (entry.id)}
        {@const active = activeIds.includes(entry.id)}
        <button
          type="button"
          class="animation-card"
          class:active
          aria-pressed={active}
          data-testid={`animation-${entry.id}`}
          data-category={entry.category}
          data-source={entry.sourceKind}
          onmouseenter={() => preview(entry)}
          onmouseleave={() => preview(null)}
          onclick={() => onSelect(entry)}
        >
          <span class="card-top">
            <strong>{entry.label}</strong>
            <span class="source-badge" class:addon={entry.sourceKind === 'addon'}>{entry.sourceLabel}</span>
          </span>
          <span class="description">{entry.description}</span>
          <span class="tags" aria-hidden="true">
            {#each entry.tags.slice(0, 3) as tag (tag)}
              <span>{tag}</span>
            {/each}
          </span>
          <span class="card-footer">
            <span>{entry.category} · {entry.cameraPreset}</span>
            <span class="preview-label">{active ? 'Active' : 'Preview'}</span>
          </span>
        </button>
      {/each}
    </div>
  {:else}
    <div class="empty-state">
      <strong>No animations match these filters.</strong>
      <p>Try another name or include a different source or category.</p>
      <button type="button" onclick={clearFilters}>Clear filters</button>
    </div>
  {/if}
</div>

<style>
  .animation-library,
  .library-intro,
  .library-filters,
  .animation-card,
  .card-top,
  .card-footer,
  .empty-state {
    display: grid;
  }
  .animation-library {
    gap: 0.75rem;
  }
  .library-intro {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 0.65rem;
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: 0.95rem;
  }
  p,
  .description,
  .results-meta {
    color: var(--muted);
  }
  p {
    margin-top: 0.2rem;
    font-size: 0.75rem;
    line-height: 1.45;
  }
  .layer-count {
    padding: 0.2rem 0.45rem;
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--sodium);
    font-size: 0.68rem;
    white-space: nowrap;
  }
  .library-filters {
    grid-template-columns: minmax(10rem, 1fr) repeat(2, minmax(7rem, auto));
    gap: 0.5rem;
    align-items: end;
  }
  label {
    display: grid;
    gap: 0.22rem;
    min-width: 0;
    color: var(--muted);
    font-size: 0.7rem;
  }
  input,
  select {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }
  .active-filter {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    grid-column: 1 / -1;
    justify-self: start;
    width: auto;
    cursor: pointer;
  }
  .active-filter input[type='checkbox'] {
    width: auto;
    flex: none;
    margin: 0;
  }
  .results-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.72rem;
  }
  .results-meta button,
  .empty-state button {
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--sodium);
    font: inherit;
    cursor: pointer;
  }
  .animation-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
    gap: 0.55rem;
    align-items: stretch;
  }
  .animation-card {
    gap: 0.5rem;
    min-width: 0;
    padding: 0.65rem;
    border: 1px solid var(--line);
    border-radius: 0.55rem;
    background: var(--sunken);
    color: inherit;
    text-align: left;
    cursor: pointer;
    transition:
      border-color 120ms ease,
      background 120ms ease;
  }
  .animation-card:hover {
    border-color: color-mix(in srgb, var(--accent) 60%, var(--line));
  }
  .animation-card.active {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 9%, var(--sunken));
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .card-top,
  .card-footer {
    gap: 0.4rem;
  }
  .card-top {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
  }
  .card-top strong {
    font-size: 0.84rem;
  }
  .source-badge {
    max-width: 7rem;
    overflow: hidden;
    color: var(--muted);
    font-size: 0.6rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .source-badge.addon {
    color: var(--sodium);
  }
  .description {
    min-height: 2.7em;
    font-size: 0.72rem;
    line-height: 1.4;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .tags > span {
    padding: 0.1rem 0.3rem;
    border-radius: 0.25rem;
    background: var(--raised);
    color: var(--muted);
    font-size: 0.6rem;
  }
  .card-footer {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    margin-top: auto;
    color: var(--muted);
    font-size: 0.64rem;
    text-transform: capitalize;
  }
  .preview-label {
    color: var(--sodium);
    font-weight: 700;
  }
  .empty-state {
    justify-items: start;
    gap: 0.45rem;
    padding: 1rem;
    border: 1px dashed var(--line);
    border-radius: 0.55rem;
    font-size: 0.8rem;
  }
  @media (max-width: 600px) {
    .library-filters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .search-field {
      grid-column: 1 / -1;
    }
    .animation-grid {
      grid-template-columns: 1fr;
    }
    .description {
      min-height: 0;
    }
  }
</style>
