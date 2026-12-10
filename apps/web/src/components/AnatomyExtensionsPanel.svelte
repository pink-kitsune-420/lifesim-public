<script lang="ts">
  import { formatLengthCm, type AnatomyModExtension, type AnatomyModField, type MeasurementUnit } from '@lifesim/bundled';

  let {
    extensions,
    values,
    unit = 'metric',
    onChange,
  }: {
    extensions: AnatomyModExtension[];
    values: Record<string, string | boolean | number>;
    unit?: MeasurementUnit;
    onChange: (next: Record<string, string | boolean | number>) => void;
  } = $props();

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

  function setField(extId: string, key: string, val: string | boolean | number) {
    onChange({ ...values, [`${extId}:${key}`]: val });
  }

  function formatSliderVal(fld: AnatomyModField, raw: unknown): string {
    const num = Number(raw ?? fld.defaultValue ?? fld.min ?? 100);
    if (fld.unit === 'cm') return formatLengthCm(num, unit);
    if (fld.unit === 'pct') return `${Math.round(num)}%`;
    if (fld.unit === 'deg') return `${Math.round(num)}°`;
    if (fld.unit === 'mm') return `${Math.round(num)} mm`;
    return String(num);
  }
</script>

{#if extensions.length}
  <div class="ext-root">
    {#each extensions as ext (ext.id)}
      <section class="ext-card" aria-label={ext.label}>
        <header class="ext-head">
          <h4>{ext.label}</h4>
          {#if ext.description}<p class="ext-desc">{ext.description}</p>{/if}
        </header>
        {#each groupFields(ext.fields) as grp (grp.title)}
          <div class="ext-section">
            {#if grp.title !== 'Options' || ext.fields.some((f) => !!f.section)}
              <h5>{grp.title}</h5>
            {/if}
            <div class="ext-grid">
              {#each grp.fields as fld (fld.key)}
                {@const fullKey = `${ext.id}:${fld.key}`}
                {@const curVal = values[fullKey] ?? values[fld.key] ?? fld.defaultValue}
                {#if fld.kind === 'chips'}
                  <div class="ext-field ext-full">
                    <span class="ext-lbl">{fld.label}</span>
                    {#if fld.hint}<span class="ext-hint">{fld.hint}</span>{/if}
                    <div class="ext-chips" role="group" aria-label={fld.label}>
                      {#each fld.options ?? [] as opt (opt.id)}
                        {@const selected = String(curVal ?? fld.options?.[0]?.id ?? '') === opt.id}
                        <button
                          type="button"
                          class="ext-chip"
                          class:on={selected}
                          aria-pressed={selected}
                          onclick={() => setField(ext.id, fld.key, opt.id)}
                        >
                          {opt.label}
                        </button>
                      {/each}
                    </div>
                  </div>
                {:else if fld.kind === 'select'}
                  <label class="ext-field">
                    <span class="ext-lbl">{fld.label}</span>
                    <select
                      aria-label={fld.label}
                      value={String(curVal ?? fld.options?.[0]?.id ?? '')}
                      onchange={(e) => setField(ext.id, fld.key, e.currentTarget.value)}
                    >
                      {#each fld.options ?? [] as opt (opt.id)}
                        <option value={opt.id}>{opt.label}</option>
                      {/each}
                    </select>
                    {#if fld.hint}<span class="ext-hint">{fld.hint}</span>{/if}
                  </label>
                {:else if fld.kind === 'slider'}
                  <label class="ext-slider">
                    <span class="ext-lbl">
                      <span>{fld.label}</span>
                      <b>{formatSliderVal(fld, curVal)}</b>
                    </span>
                    <input
                      type="range"
                      aria-label={fld.label}
                      min={fld.min ?? 60}
                      max={fld.max ?? 150}
                      step={fld.step ?? 5}
                      value={Number(curVal ?? fld.defaultValue ?? 100)}
                      oninput={(e) => setField(ext.id, fld.key, Number(e.currentTarget.value))}
                    />
                    {#if fld.hint}<span class="ext-hint">{fld.hint}</span>{/if}
                  </label>
                {:else if fld.kind === 'text'}
                  <label class="ext-field ext-full">
                    <span class="ext-lbl">{fld.label}</span>
                    <input
                      type="text"
                      aria-label={fld.label}
                      maxlength="180"
                      placeholder={fld.placeholder ?? ''}
                      value={String(curVal ?? '')}
                      onchange={(e) => setField(ext.id, fld.key, e.currentTarget.value)}
                    />
                    {#if fld.hint}<span class="ext-hint">{fld.hint}</span>{/if}
                  </label>
                {:else}
                  <label class="ext-toggle ext-full">
                    <input
                      type="checkbox"
                      aria-label={fld.label}
                      checked={Boolean(curVal ?? false)}
                      onchange={(e) => setField(ext.id, fld.key, e.currentTarget.checked)}
                    />
                    <span>
                      <strong>{fld.label}</strong>
                      {#if fld.hint}<span class="ext-hint">{fld.hint}</span>{/if}
                    </span>
                  </label>
                {/if}
              {/each}
            </div>
          </div>
        {/each}
      </section>
    {/each}
  </div>
{/if}

<style>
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
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.6rem;
  }
  .ext-field {
    display: grid;
    gap: 0.24rem;
    min-width: 0;
    align-content: start;
  }
  .ext-full {
    grid-column: 1 / -1;
  }
  .ext-lbl {
    font-size: var(--t-xs);
    font-weight: 600;
    color: var(--paper);
  }
  .ext-hint {
    display: block;
    font-size: 0.72rem;
    color: var(--muted);
    line-height: 1.35;
  }
  .ext-field select,
  .ext-field input[type='text'] {
    width: 100%;
    min-width: 0;
    min-height: 2.35rem;
    padding: 0.35rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .ext-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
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
  .ext-chip.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
    color: var(--paper);
  }
  .ext-toggle {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    padding: 0.5rem 0.65rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    cursor: pointer;
  }
  .ext-toggle input[type='checkbox'] {
    width: 1.15rem;
    height: 1.15rem;
    margin-top: 0.15rem;
    accent-color: var(--sodium);
    flex: none;
  }
  .ext-toggle strong {
    display: block;
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .ext-slider {
    display: grid;
    gap: 0.25rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .ext-slider .ext-lbl {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .ext-slider b {
    color: var(--sodium);
    font-size: var(--t-xs);
    font-weight: 700;
  }
  .ext-slider input[type='range'] {
    width: 100%;
    accent-color: var(--sodium);
  }
</style>
