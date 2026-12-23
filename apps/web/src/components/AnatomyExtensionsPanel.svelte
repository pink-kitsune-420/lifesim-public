<script lang="ts">
  import { fieldVisibility } from '../lib/studio/field-visibility';
  import { rigPaletteFromVisualSpec, formatLengthCm, type AnatomyModExtension, type AnatomyModField, type MeasurementUnit } from '@lifesim/bundled';
  import StudioControl from './StudioControl.svelte';
  import { createStudio, useStudio } from '../lib/studio/session.svelte';

  let {
    extensions,
    values,
    unit = 'metric',
    speciesId = undefined,
    quickPortOnly = false,
    onChange,
  }: {
    extensions: AnatomyModExtension[];
    values: Record<string, string | number | boolean>;
    onChange?: (values: Record<string, string | number | boolean>) => void;
    unit?: MeasurementUnit;
    speciesId?: string;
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
  let mode = $state<'All' | 'Guided' | 'Favorites' | 'Recent' | 'Changed'>('Guided');
  const modes = ['Guided', 'All', 'Favorites', 'Recent', 'Changed'] as const;
  const modeHints: Record<(typeof modes)[number], string> = {
    Guided: 'Essential controls only — switch to All for fine-tuning.',
    All: 'Show every control and advanced physics drawer.',
    Favorites: 'Show starred controls.',
    Recent: 'Show recently edited controls.',
    Changed: 'Show controls modified from default.',
  };
  const filtering = $derived(!!query.trim() || mode !== 'All');
  let openSections = $state<Record<string, boolean>>({});
  let openAdv = $state<Record<string, boolean>>({});
  const isSectionOpen = (title: string, idx: number) => filtering || (openSections[title] ?? idx === 0);
  const isAdvOpen = (title: string, primaryCount: number) => filtering || primaryCount === 0 || !!openAdv[title];
  const readNormalized = (extId: string, raw: Record<string, string | number | boolean>) => {
    const out: Record<string, string | number | boolean> = { ...raw };
    const prefix = `${extId}:`;
    for (const [k, v] of Object.entries(raw)) {
      if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
    }
    return out;
  };
  const visibleExtensions = $derived.by(() => {
    const seenExt = new Set<string>();
    return extensions
      .filter((ext) => {
        if (seenExt.has(ext.id)) return false;
        seenExt.add(ext.id);
        return true;
      })
      .map((ext) => {
        const visible = fieldVisibility(readNormalized(ext.id, values));
        const seenField = new Set<string>();
        const visibleFields = ext.fields.filter((f) => {
          if (seenField.has(f.key)) return false;
          if (quickPortOnly && !f.quickPort) return false;
          if (!visible(f.visibleWhen)) return false;
          seenField.add(f.key);
          return true;
        });
        const seenPreset = new Set<string>();
        const quickPresets = (quickPortOnly ? (ext.studioPresets ?? []).filter((p) => p.quickPort) : ext.studioPresets)?.filter((p) => {
          const pk = p.id ?? p.label;
          if (seenPreset.has(pk)) return false;
          seenPreset.add(pk);
          return true;
        });
        return { ...ext, fields: visibleFields, studioPresets: quickPresets };
      })
      .filter((ext) => ext.fields.length || (ext.studioPresets?.length ?? 0) > 0);
  });
  const count = $derived(visibleExtensions.reduce((n, ext) => n + ext.fields.length, 0));
  const filtered = $derived.by(() => {
    if (!filtering) return visibleExtensions;
    const ids = new Set(studio.registry.list(query).map((d) => d.id));
    const doc = studio.doc;
    const changed = new Set(doc.modified);
    return visibleExtensions
      .map((ext) => {
        const fields = ext.fields.filter((f) => {
          const id = ext.id + ':' + f.key;
          if (!ids.has(id)) return false;
          if (mode === 'Guided') return !f.advanced;
          if (mode === 'Favorites') return doc.favorites.has(id);
          if (mode === 'Recent') return doc.recent.includes(id);
          if (mode === 'Changed') return changed.has(id);
          return true;
        });
        return { ...ext, fields };
      })
      .filter((ext) => ext.fields.length);
  });
  function speciesPatch(id: string, species: string | undefined, current: typeof values) {
    const ext = extensions.find((item) => item.id === id);
    if (!species || !ext?.speciesDefaults) return {};
    const patch: typeof values = {};
    const known = readNormalized(id, current);
    try {
      const own = Object.fromEntries(ext.fields.filter((f) => known[f.key] !== undefined).map((f) => [f.key, known[f.key]!]));
      for (const [key, value] of Object.entries(ext.speciesDefaults(species, own))) {
        if (known[key] === undefined && ext.fields.some((f) => f.key === key)) patch[id + ':' + key] = value;
      }
    } catch {
      return {};
    }
    return patch;
  }
  function resetSection(extId: string, title: string) {
    const ext = extensions.find((item) => item.id === extId);
    const fields = ext?.fields.filter((f) => (f.section?.trim() || 'Options') === title) ?? [];
    studio.run((d) => {
      const modified = new Set(d.modified);
      const ids = fields.map((f) => extId + ':' + f.key).filter((id) => d.registry.get(id) && modified.has(id));
      if (ids.length) d.setMany(Object.fromEntries(ids.map((id) => [id, d.original[id]])), 'Restore ' + title);
    });
  }
  type SectionGroup = { title: string; primary: AnatomyModField[]; advanced: AnatomyModField[]; total: number };

  type PresetItem = NonNullable<AnatomyModExtension['studioPresets']>[number];
  type PresetGroup = { group: string; items: PresetItem[] };
  type RefGroup = NonNullable<AnatomyModExtension['anatomyReference']>[number];

  function filterReference(ref: RefGroup[] | undefined, rawQuery: string): RefGroup[] {
    if (!ref?.length) return [];
    const q = rawQuery.trim().toLowerCase();
    if (!q) return ref;
    return ref
      .map((grp) => ({
        group: grp.group,
        terms: grp.group.toLowerCase().includes(q)
          ? grp.terms
          : grp.terms.filter(
              (t) => t.term.toLowerCase().includes(q) || (t.latin?.toLowerCase().includes(q) ?? false) || t.summary.toLowerCase().includes(q),
            ),
      }))
      .filter((grp) => grp.terms.length > 0);
  }

  function groupPresets(presets: PresetItem[]): PresetGroup[] {
    const map = new Map<string, PresetItem[]>();
    const seen = new Set<string>();
    for (const p of presets) {
      const pk = p.id ?? p.label;
      if (seen.has(pk)) continue;
      seen.add(pk);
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
      <div class="ext-presets" role="group" aria-label="Control filters">
        {#each modes as choice}
          <button
            type="button"
            class="ext-chip"
            class:active={mode === choice}
            aria-pressed={mode === choice}
            title={modeHints[choice]}
            onclick={() => (mode = choice)}
          >
            {choice}
          </button>
        {/each}
      </div>
      <div class="field-search">
        <input aria-label="Search add-on controls" type="search" placeholder={'Filter ' + count + ' visible controls'} bind:value={query} />
        {#if filtering}<button
            type="button"
            class="ext-chip"
            onclick={() => {
              query = '';
              mode = 'All';
            }}
          >
            Clear filter
          </button>{/if}
      </div>
      {#if !filtered.length}<p class="ext-desc" role="status">No matching controls. Try a different name or clear the filter.</p>{/if}
    {/if}
    {#each filtered as ext (ext.id)}
      {@const quickList = !filtering && !quickPortOnly ? quickFieldsOf(ext.fields) : []}
      {@const quickKeys = new Set(quickList.map((f) => f.key))}
      <section class="ext-card" aria-label={ext.label}>
        {#if !quickPortOnly}
          {@const suggested = speciesPatch(ext.id, speciesId, values)}
          <header class="ext-head">
            <h4>{ext.label}</h4>
            {#if ext.description}<p class="ext-desc">{ext.description}</p>{/if}
          </header>
          {#if Object.keys(suggested).length && !filtering}
            <div class="ext-presets">
              <button class="ext-chip" type="button" onclick={() => studio.editBatch(suggested, 'Apply species defaults')}>
                Apply species defaults
              </button>
              <span class="ext-desc">Fills {Object.keys(suggested).length} unset choices. Keeps your edits and body configuration.</span>
            </div>
          {/if}
        {/if}
        {#if (mode === 'Guided' || mode === 'All') && !query && ext.studioPresets?.length}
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
                        const entries = Object.entries(preset.values);
                        const fullFields = extensions.find((e) => e.id === ext.id)?.fields ?? ext.fields;
                        if (entries.some(([key]) => !fullFields.some((f) => f.key === key))) {
                          studio.report('Preset requires unavailable fields.');
                          return;
                        }
                        const patch = Object.fromEntries(entries.map(([key, v]) => [ext.id + ':' + key, v]));
                        if ('editBatch' in studio && typeof studio.editBatch === 'function') {
                          studio.editBatch(patch, preset.label);
                        } else {
                          studio.run((d) => {
                            d.setMany(patch, preset.label);
                          });
                        }
                        // Auto-open sections touched by non-default preset choices so detailed sliders are immediately reachable.
                        const defaultByKey = new Map(fullFields.map((f) => [f.key, f.defaultValue]));
                        const touched = new Set(entries.filter(([k, v]) => defaultByKey.get(k) !== v).map(([k]) => k));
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
              bind:open={
                () => isSectionOpen(grp.title, idx),
                (value) => {
                  if (!filtering) openSections[grp.title] = value;
                }
              }
            >
              <summary class="ext-section-head">
                <span>{grp.title}</span>
                <small class="ext-count">{grp.total}</small>
              </summary>
              {#if !quickPortOnly && !filtering && ext.fields.some((f) => (f.section?.trim() || 'Options') === grp.title && studio.modified(ext.id + ':' + f.key))}
                <button class="ext-chip" type="button" aria-label={'Restore section ' + grp.title} onclick={() => resetSection(ext.id, grp.title)}>
                  Restore section
                </button>
              {/if}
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
                  bind:open={
                    () => isAdvOpen(grp.title, grp.primary.length),
                    (value) => {
                      if (!filtering) openAdv[grp.title] = value;
                    }
                  }
                >
                  <summary title="Secondary physics, stiffness, and fine-tuning controls (switch to All or expand to adjust)">
                    Advanced physics &amp; fine-tuning ({grp.advanced.length})
                  </summary>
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
          {@const matchedRef = filterReference(ext.anatomyReference, query)}
          {#if matchedRef.length}
            <details class="ext-section ext-ref" open={!!query.trim()}>
              <summary class="ext-section-head">
                <span>Anatomy reference &amp; terminology</span>
                <small class="ext-count">{matchedRef.reduce((n, g) => n + g.terms.length, 0)}</small>
              </summary>
              <div class="ext-ref-groups">
                {#each matchedRef as rg (rg.group)}
                  <div class="ext-ref-group">
                    <span class="ext-group-label">{rg.group}</span>
                    <dl class="ext-ref-list">
                      {#each rg.terms as t (t.term)}
                        <div class="ext-ref-item">
                          <dt>
                            <strong>{t.term}</strong>{#if t.latin}
                              <em>({t.latin})</em>{/if}
                          </dt>
                          <dd>{t.summary}</dd>
                        </div>
                      {/each}
                    </dl>
                  </div>
                {/each}
              </div>
            </details>
          {/if}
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
  .ext-ref-groups {
    display: grid;
    gap: 0.6rem;
  }
  .ext-ref-group {
    display: grid;
    gap: 0.3rem;
  }
  .ext-ref-list {
    margin: 0;
    display: grid;
    gap: 0.32rem;
  }
  .ext-ref-item {
    padding: 0.35rem 0.5rem;
    border-radius: 0.45rem;
    background: color-mix(in srgb, var(--sunken) 78%, transparent);
    border: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
  }
  .ext-ref-item dt {
    font-size: 0.78rem;
    color: var(--paper);
  }
  .ext-ref-item dt em {
    color: var(--sodium, #ffba60);
    font-style: italic;
    font-weight: 400;
  }
  .ext-ref-item dd {
    margin: 0.14rem 0 0;
    font-size: 0.74rem;
    color: var(--muted);
    line-height: 1.38;
  }
</style>
