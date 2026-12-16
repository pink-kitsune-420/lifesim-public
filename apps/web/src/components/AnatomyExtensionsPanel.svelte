<script lang="ts">
  import { rigPaletteFromVisualSpec, formatLengthCm, type AnatomyModExtension, type AnatomyModField, type MeasurementUnit } from '@lifesim/bundled';
  import StudioControl from './StudioControl.svelte';
  import { createStudio, useStudio } from '../lib/studio/session.svelte';

  let {
    extensions,
    values,
    unit = 'metric',
    quickPortOnly = false,
    onChange,
  }: {
    extensions: AnatomyModExtension[];
    values: Record<string, string | number | boolean>;
    onChange?: (values: Record<string, string | number | boolean>) => void;
    unit?: MeasurementUnit;
    quickPortOnly?: boolean;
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
  let openSections = $state<Record<string, boolean>>({});
  let openAdv = $state<Record<string, boolean>>({});
  const isSectionOpen = (title: string, idx: number) => !!query.trim() || (openSections[title] ?? idx === 0);
  const isAdvOpen = (title: string, primaryCount: number) => !!query.trim() || primaryCount === 0 || !!openAdv[title];
  const readNormalized = (extId: string, raw: Record<string, string | number | boolean>) => {
    const out: Record<string, string | number | boolean> = { ...raw };
    const prefix = `${extId}:`;
    for (const [k, v] of Object.entries(raw)) {
      if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
    }
    return out;
  };
  const visibleExtensions = $derived.by(() =>
    extensions
      .map((ext) => {
        const norm = readNormalized(ext.id, values);
        const visibleFields = ext.fields.filter((f) => {
          if (quickPortOnly && !f.quickPort) return false;
          if (typeof f.visibleWhen !== 'function') return true;
          try {
            return f.visibleWhen(norm) !== false;
          } catch {
            return true;
          }
        });
        const quickPresets = quickPortOnly ? (ext.studioPresets ?? []).filter((p) => p.quickPort) : ext.studioPresets;
        return { ...ext, fields: visibleFields, studioPresets: quickPresets };
      })
      .filter((ext) => ext.fields.length || (ext.studioPresets?.length ?? 0) > 0),
  );
  const count = $derived(visibleExtensions.reduce((n, ext) => n + ext.fields.length, 0));
  const filtered = $derived.by(() => {
    if (!query.trim()) return visibleExtensions;
    const ids = new Set(studio.registry.list(query).map((d) => d.id));
    return visibleExtensions
      .map((ext) => ({ ...ext, fields: ext.fields.filter((f) => ids.has(ext.id + ':' + f.key)) }))
      .filter((ext) => ext.fields.length);
  });
  type SectionGroup = { title: string; primary: AnatomyModField[]; advanced: AnatomyModField[]; total: number };

  type PresetItem = NonNullable<AnatomyModExtension['studioPresets']>[number];
  type PresetGroup = { group: string; items: PresetItem[] };

  function groupPresets(presets: PresetItem[]): PresetGroup[] {
    const map = new Map<string, PresetItem[]>();
    for (const p of presets) {
      const g = p.group?.trim() || 'Presets';
      let list = map.get(g);
      if (!list) {
        list = [];
        map.set(g, list);
      }
      list.push(p);
    }
    return [...map.entries()].map(([group, items]) => ({ group, items }));
  }

  function isPresetActive(extId: string, preset: PresetItem): boolean {
    const norm = readNormalized(extId, values);
    const entries = Object.entries(preset.values);
    return entries.length > 0 && entries.every(([k, v]) => norm[k] === v);
  }

  function quickFieldsOf(fields: AnatomyModField[]): AnatomyModField[] {
    return fields.filter((f) => f.quick && !f.advanced);
  }

  function groupFields(fields: AnatomyModField[], excludeKeys?: Set<string>): SectionGroup[] {
    const groups = new Map<string, { primary: AnatomyModField[]; advanced: AnatomyModField[] }>();
    for (const fld of fields) {
      if (excludeKeys?.has(fld.key)) continue;
      const title = fld.section?.trim() || 'Options';
      let bucket = groups.get(title);
      if (!bucket) {
        bucket = { primary: [], advanced: [] };
        groups.set(title, bucket);
      }
      if (fld.advanced) bucket.advanced.push(fld);
      else bucket.primary.push(fld);
    }
    return [...groups.entries()].map(([title, bucket]) => ({
      title,
      primary: bucket.primary,
      advanced: bucket.advanced,
      total: bucket.primary.length + bucket.advanced.length,
    }));
  }
</script>

{#if visibleExtensions.length}
  <div class="ext-root" data-observer-private>
    {#if !quickPortOnly && (count > 0 || query)}
      <div class="field-search">
        <input aria-label="Search add-on controls" type="search" placeholder={'Filter ' + count + ' visible controls'} bind:value={query} />
        {#if query}<button type="button" class="ext-chip" onclick={() => (query = '')}>Clear filter</button>{/if}
      </div>
      {#if !filtered.length}<p class="ext-desc" role="status">No matching controls. Try a different name or clear the filter.</p>{/if}
    {/if}
    {#each filtered as ext (ext.id)}
      {@const quickList = !query && !quickPortOnly ? quickFieldsOf(ext.fields) : []}
      {@const quickKeys = new Set(quickList.map((f) => f.key))}
      <section class="ext-card" aria-label={ext.label}>
        {#if !quickPortOnly}
          <header class="ext-head">
            <h4>{ext.label}</h4>
            {#if ext.description}<p class="ext-desc">{ext.description}</p>{/if}
          </header>
        {/if}
        {#if !query && ext.studioPresets?.length}
          {@const presetGroups = groupPresets(ext.studioPresets)}
          <div class="ext-preset-groups">
            {#each presetGroups as pg (pg.group)}
              <div class="ext-preset-group">
                {#if !quickPortOnly && presetGroups.length > 1}<span class="ext-group-label">{pg.group}</span>{/if}
                <div class="ext-presets">
                  {#each pg.items as preset (preset.id ?? preset.label)}
                    {@const activePreset = isPresetActive(ext.id, preset)}
                    <button
                      type="button"
                      class="ext-chip"
                      class:active={activePreset}
                      aria-pressed={activePreset}
                      onclick={() => {
                        studio.run((d) => {
                          const entries = Object.entries(preset.values);
                          const fullFields = extensions.find((e) => e.id === ext.id)?.fields ?? ext.fields;
                          if (entries.some(([key]) => !fullFields.some((f) => f.key === key))) throw Error('Preset requires unavailable fields.');
                          d.setMany(Object.fromEntries(entries.map(([key, v]) => [ext.id + ':' + key, v])), preset.label);
                        });
                        // Auto-open sections touched by this preset so detailed sliders are immediately reachable.
                        const fullFields = extensions.find((e) => e.id === ext.id)?.fields ?? ext.fields;
                        const touched = new Set(Object.keys(preset.values));
                        const nextOpen = { ...openSections };
                        for (const f of fullFields) {
                          if (touched.has(f.key) && f.section) nextOpen[f.section] = true;
                        }
                        openSections = nextOpen;
                      }}
                    >
                      {preset.label}
                    </button>
                  {/each}
                </div>
              </div>
            {/each}
          </div>
        {/if}
        {#if quickPortOnly}
          {#if ext.fields.length}
            <div class="ext-grid">
              {#each ext.fields as fld (fld.key)}
                {@const fullKey = `${ext.id}:${fld.key}`}
                {@const curVal = values[fullKey] ?? values[fld.key] ?? fld.defaultValue}
                <StudioControl id={fullKey} measurement={fld.unit === 'cm' ? formatLengthCm(Number(curVal), unit) : undefined} />
              {/each}
            </div>
          {/if}
        {:else}
          {#if quickList.length}
            <div class="ext-quick-box" aria-label="Quick anatomy controls">
              <span class="ext-group-label">Quick controls</span>
              <div class="ext-grid">
                {#each quickList as fld (fld.key)}
                  {@const fullKey = `${ext.id}:${fld.key}`}
                  {@const curVal = values[fullKey] ?? values[fld.key] ?? fld.defaultValue}
                  <StudioControl id={fullKey} measurement={fld.unit === 'cm' ? formatLengthCm(Number(curVal), unit) : undefined} />
                {/each}
              </div>
            </div>
          {/if}
          {#each groupFields(ext.fields, quickKeys) as grp, idx (grp.title)}
            <details
              class="ext-section"
              open={isSectionOpen(grp.title, idx)}
              ontoggle={(e) => {
                if (!query.trim()) openSections[grp.title] = e.currentTarget.open;
              }}
            >
              <summary class="ext-section-head">
                <span>{grp.title}</span>
                <small class="ext-count">{grp.total}</small>
              </summary>
              {#if grp.primary.length}
                <div class="ext-grid">
                  {#each grp.primary as fld (fld.key)}
                    {@const fullKey = `${ext.id}:${fld.key}`}
                    {@const curVal = values[fullKey] ?? values[fld.key] ?? fld.defaultValue}
                    <StudioControl id={fullKey} measurement={fld.unit === 'cm' ? formatLengthCm(Number(curVal), unit) : undefined} />
                  {/each}
                </div>
              {/if}
              {#if grp.advanced.length}
                <details
                  class="ext-adv"
                  open={isAdvOpen(grp.title, grp.primary.length)}
                  ontoggle={(e) => {
                    if (!query.trim()) openAdv[grp.title] = e.currentTarget.open;
                  }}
                >
                  <summary>Advanced physics &amp; fine-tuning ({grp.advanced.length})</summary>
                  <div class="ext-grid">
                    {#each grp.advanced as fld (fld.key)}
                      {@const fullKey = `${ext.id}:${fld.key}`}
                      {@const curVal = values[fullKey] ?? values[fld.key] ?? fld.defaultValue}
                      <StudioControl id={fullKey} measurement={fld.unit === 'cm' ? formatLengthCm(Number(curVal), unit) : undefined} />
                    {/each}
                  </div>
                </details>
              {/if}
            </details>
          {/each}
        {/if}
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
    gap: 0.55rem;
    padding-top: 0.55rem;
    border-top: 1px solid color-mix(in srgb, var(--line) 75%, transparent);
  }
  .ext-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    cursor: pointer;
    font-size: 0.76rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--paper);
    list-style: none;
    padding: 0.15rem 0;
  }
  .ext-section-head::-webkit-details-marker {
    display: none;
  }
  .ext-count {
    font-size: 0.7rem;
    color: var(--muted);
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 0.05rem 0.45rem;
  }
  .ext-preset-groups {
    display: grid;
    gap: 0.45rem;
  }
  .ext-preset-group {
    display: grid;
    gap: 0.25rem;
  }
  .ext-group-label {
    font-size: 0.68rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--muted);
  }
  .ext-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .ext-quick-box {
    display: grid;
    gap: 0.45rem;
    padding: 0.6rem;
    border-radius: 0.55rem;
    border: 1px solid color-mix(in srgb, var(--sodium, #ffba60) 35%, var(--line));
    background: color-mix(in srgb, var(--raised) 70%, var(--sunken));
  }
  .ext-adv {
    margin-top: 0.35rem;
    padding: 0.5rem 0.65rem;
    border-radius: 0.5rem;
    border: 1px dashed color-mix(in srgb, var(--line) 80%, transparent);
    background: color-mix(in srgb, var(--sunken) 65%, transparent);
  }
  .ext-adv > summary {
    cursor: pointer;
    font-size: 0.76rem;
    font-weight: 600;
    color: var(--muted);
  }
  .ext-adv[open] > summary {
    margin-bottom: 0.55rem;
  }
  .ext-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(14.5rem, 100%), 1fr));
    gap: 0.6rem;
  }
  .ext-chip {
    min-height: 2.15rem;
    padding: 0.22rem 0.62rem;
    border-radius: var(--r-pill, 999px);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .ext-chip.active {
    border-color: var(--sodium, #ffba60);
    background: color-mix(in srgb, var(--sodium, #ffba60) 18%, var(--raised));
    color: var(--sodium, #ffba60);
  }
</style>
