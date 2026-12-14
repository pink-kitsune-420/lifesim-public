<script lang="ts">
  import { rigPaletteFromVisualSpec, formatLengthCm, type AnatomyModExtension, type AnatomyModField, type MeasurementUnit } from '@lifesim/bundled';
  import StudioControl from './StudioControl.svelte';
  import { createStudio, useStudio } from '../lib/studio/session.svelte';

  let {
    extensions,
    values,
    unit = 'metric',
    onChange,
  }: {
    extensions: AnatomyModExtension[];
    values: Record<string, string | number | boolean>;
    onChange?: (values: Record<string, string | number | boolean>) => void;
    unit?: MeasurementUnit;
  } = $props();
  // The live identity dashboard already has a gameplay event callback.
  const studio =
    useStudio() ??
    createStudio(
      () => ({ look: {}, fields: values, traits: {} }),
      () => rigPaletteFromVisualSpec({}),
      () => extensions,
      (next) => onChange?.(next.fields),
      true,
    );
  let query = $state('');
  const count = $derived(extensions.reduce((n, ext) => n + ext.fields.length, 0));
  const filtered = $derived.by(() => {
    const ids = new Set(studio.registry.list(query).map((d) => d.id));
    return extensions.map((ext) => ({ ...ext, fields: ext.fields.filter((f) => ids.has(ext.id + ':' + f.key)) })).filter((ext) => ext.fields.length);
  });
  type SectionGroup = { title: string; fields: AnatomyModField[] };

  function groupFields(fields: AnatomyModField[]): SectionGroup[] {
    const groups = new Map<string, AnatomyModField[]>();
    for (const fld of fields) {
      const title = fld.section?.trim() || 'Options';
      const arr = groups.get(title);
      if (arr) arr.push(fld);
      else groups.set(title, [fld]);
    }
    return [...groups.entries()].map(([title, items]) => ({ title, fields: items }));
  }
</script>

{#if extensions.length}
  <div class="ext-root" data-observer-private>
    {#if count > 0 || query}
      <div class="field-search">
        <input aria-label="Search add-on controls" type="search" placeholder={'Search ' + count + ' add-on controls'} bind:value={query} />
        {#if query}<button type="button" class="ext-chip" onclick={() => (query = '')}>Clear filter</button>{/if}
      </div>
      {#if !filtered.length}<p class="ext-desc" role="status">No matching controls. Try a different name or clear the filter.</p>{/if}
    {/if}
    {#each filtered as ext (ext.id)}
      <section class="ext-card" aria-label={ext.label}>
        <header class="ext-head">
          <h4>{ext.label}</h4>
          {#if ext.description}<p class="ext-desc">{ext.description}</p>{/if}
        </header>
        {#if !query && ext.studioPresets}
          {#each ext.studioPresets as preset}
            <button
              type="button"
              class="ext-chip"
              onclick={() =>
                studio.run((d) => {
                  const entries = Object.entries(preset.values);
                  if (entries.some(([key]) => !ext.fields.some((f) => f.key === key))) throw Error('Preset requires unavailable fields.');
                  d.setMany(Object.fromEntries(entries.map(([key, v]) => [ext.id + ':' + key, v])), preset.label);
                })}
            >
              {preset.label}
            </button>
          {/each}
        {/if}
        {#each groupFields(ext.fields) as grp (grp.title)}
          <div class="ext-section">
            {#if grp.title !== 'Options' || ext.fields.some((f) => !!f.section)}
              <h5>{grp.title}</h5>
            {/if}
            <div class="ext-grid">
              {#each grp.fields as fld (fld.key)}
                {@const fullKey = `${ext.id}:${fld.key}`}
                {@const curVal = values[fullKey] ?? values[fld.key] ?? fld.defaultValue}
                <StudioControl id={fullKey} measurement={fld.unit === 'cm' ? formatLengthCm(Number(curVal), unit) : undefined} />
              {/each}
            </div>
          </div>
        {/each}
      </section>
    {/each}
  </div>
{/if}

<style>
  .field-search {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .field-search input {
    min-width: 0;
    flex: 1 1 12rem;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 0.5rem;
    padding: 0.55rem 0.7rem;
    font: inherit;
    font-size: 0.85rem;
  }
  .ext-root {
    display: grid;
    gap: 0.75rem;
  }
  .ext-card {
    display: grid;
    gap: 0.75rem;
    padding: 0.85rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: color-mix(in srgb, var(--sunken) 82%, var(--raised));
  }
  .ext-head h4 {
    margin: 0;
    font-size: var(--t-sm);
    color: var(--sodium);
  }
  .ext-desc {
    margin: 0.2rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.4;
  }
  .ext-section {
    display: grid;
    gap: 0.5rem;
    padding-top: 0.55rem;
    border-top: 1px solid color-mix(in srgb, var(--line) 75%, transparent);
  }
  .ext-section h5 {
    margin: 0;
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--muted);
  }
  .ext-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
    gap: 0.6rem;
  }
  .ext-chip {
    min-height: 2.35rem;
    padding: 0.25rem 0.68rem;
    border-radius: var(--r-pill, 999px);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
</style>
