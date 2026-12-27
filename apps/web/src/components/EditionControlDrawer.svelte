<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    editionControlSectionsOf,
    onEditionChange,
    onEditionControlsChange,
    type EditionControlContext,
    type EditionControlField,
    type EditionControlPreset,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let tick = $state(0);
  let feedback = $state<Record<string, string>>({});
  const offEd = onEditionChange(() => tick++);
  const offCtrl = onEditionControlsChange(() => tick++);
  onDestroy(() => {
    offEd();
    offCtrl();
  });

  const ctx = $derived.by<EditionControlContext>(() => {
    session.version;
    return {
      game: session.game,
      mutate(fn) {
        if (!session.game) return;
        session.mutate((g) => fn(g));
        tick++;
      },
    };
  });

  const sections = $derived.by(() => {
    tick;
    session.version;
    return editionControlSectionsOf(session.game?.player.age);
  });

  function applyPreset(sectionId: string, preset: EditionControlPreset) {
    try {
      const msg = preset.apply(ctx);
      tick++;
      if (msg) feedback = { ...feedback, [sectionId]: msg };
    } catch (err) {
      feedback = { ...feedback, [sectionId]: String(err instanceof Error ? err.message : err) };
    }
  }

  function updateField(sectionId: string, field: EditionControlField, value: unknown) {
    try {
      const msg = field.setValue?.(ctx, value);
      tick++;
      if (msg) feedback = { ...feedback, [sectionId]: msg };
    } catch (err) {
      feedback = { ...feedback, [sectionId]: String(err instanceof Error ? err.message : err) };
    }
  }

  function runAction(sectionId: string, field: EditionControlField) {
    try {
      const msg = field.onAction?.(ctx);
      tick++;
      if (msg) feedback = { ...feedback, [sectionId]: msg };
    } catch (err) {
      feedback = { ...feedback, [sectionId]: String(err instanceof Error ? err.message : err) };
    }
  }

  function runCardAction(sectionId: string, fn?: (c: EditionControlContext) => string | void) {
    if (!fn) return;
    try {
      const msg = fn(ctx);
      tick++;
      if (msg) feedback = { ...feedback, [sectionId]: msg };
    } catch (err) {
      feedback = { ...feedback, [sectionId]: String(err instanceof Error ? err.message : err) };
    }
  }

  function toggleChip(sectionId: string, field: EditionControlField, chipId: string, nextActive: boolean) {
    try {
      const msg = field.onToggleChip?.(ctx, chipId, nextActive);
      tick++;
      if (msg) feedback = { ...feedback, [sectionId]: msg };
    } catch (err) {
      feedback = { ...feedback, [sectionId]: String(err instanceof Error ? err.message : err) };
    }
  }

  let importDraft = $state<Record<string, string>>({});

  async function onImportFile(sectionId: string, field: EditionControlField, e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      updateField(sectionId, field, text);
    } catch (err) {
      feedback = { ...feedback, [sectionId]: String(err instanceof Error ? err.message : err) };
    }
  }

  function onExportJson(sectionId: string, field: EditionControlField) {
    try {
      const text = field.getExportJson?.(ctx) ?? '{}';
      const blob = new Blob([text], { type: 'application/json' });
      const dl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dl;
      a.download = field.exportFilename ?? 'export.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(dl), 2000);
      feedback = { ...feedback, [sectionId]: `Exported ${field.exportFilename ?? 'export.json'}.` };
    } catch (err) {
      feedback = { ...feedback, [sectionId]: String(err instanceof Error ? err.message : err) };
    }
  }
</script>

{#if sections.length > 0}
  <div class="edition-controls" data-testid="edition-control-drawer">
    {#each sections as section (section.id)}
      {@const badgeText = section.badge?.(ctx)}
      {@const fields = section.fields(ctx)}
      <details class="ctrl-card" open data-edition-section={section.id}>
        <summary class="ctrl-head">
          <div>
            <strong>{section.title}</strong>
            {#if section.subtitle}<small>{section.subtitle}</small>{/if}
          </div>
          {#if badgeText}<span class="ctrl-badge">{badgeText}</span>{/if}
        </summary>
        <div class="ctrl-body">
          {#if section.presets?.length}
            <div class="ctrl-presets">
              {#each section.presets as preset (preset.id)}
                <button type="button" class="ctrl-btn preset" title={preset.hint ?? preset.label} onclick={() => applyPreset(section.id, preset)}>
                  {preset.label}
                </button>
              {/each}
            </div>
          {/if}
          {#if fields.length}
            <div class="ctrl-fields">
              {#each fields as field (field.key)}
                {#if field.kind === 'toggle'}
                  <label class="ctrl-toggle">
                    <input
                      type="checkbox"
                      checked={Boolean(field.getValue?.(ctx))}
                      onchange={(e) => updateField(section.id, field, e.currentTarget.checked)}
                    />
                    <span>
                      <strong>{field.label}</strong>
                      {#if field.hint}<small>{field.hint}</small>{/if}
                    </span>
                  </label>
                {:else if field.kind === 'select'}
                  <label class="ctrl-row">
                    <span>
                      <strong>{field.label}</strong>
                      {#if field.hint}<small>{field.hint}</small>{/if}
                    </span>
                    <select value={String(field.getValue?.(ctx) ?? '')} onchange={(e) => updateField(section.id, field, e.currentTarget.value)}>
                      {#each field.options ?? [] as opt (opt.value)}
                        <option value={opt.value}>{opt.label}</option>
                      {/each}
                    </select>
                  </label>
                {:else if field.kind === 'text'}
                  <label class="ctrl-row">
                    <span>
                      <strong>{field.label}</strong>
                      {#if field.hint}<small>{field.hint}</small>{/if}
                    </span>
                    <input
                      type="text"
                      value={String(field.getValue?.(ctx) ?? '')}
                      onchange={(e) => updateField(section.id, field, e.currentTarget.value)}
                    />
                  </label>
                {:else if field.kind === 'meter'}
                  <div class="ctrl-meter-wrap" data-ctrl-meter={field.key}>
                    <div class="ctrl-meter-head">
                      <strong>{field.label}</strong>
                      <small>{field.meterText ?? `${Math.round(field.meterPct ?? 0)}%`}</small>
                    </div>
                    <div class="ctrl-meter-track">
                      <div
                        class="ctrl-meter-fill {field.meterTone ?? 'accent'}"
                        style="width:{Math.max(0, Math.min(100, Number(field.meterPct ?? 0)))}%"
                      ></div>
                    </div>
                    {#if field.hint}<small>{field.hint}</small>{/if}
                  </div>
                {:else if field.kind === 'chips'}
                  <div class="ctrl-chips-wrap" data-ctrl-chips={field.key}>
                    <strong>{field.label}</strong>
                    {#if field.hint}<small>{field.hint}</small>{/if}
                    <div class="ctrl-chip-row">
                      {#each field.chips ?? [] as chip (chip.id)}
                        <button
                          type="button"
                          class="ctrl-chip"
                          class:active={chip.active}
                          onclick={() => toggleChip(section.id, field, chip.id, !chip.active)}
                        >
                          {chip.active ? '✓ ' : ''}{chip.label}
                        </button>
                      {/each}
                    </div>
                  </div>
                {:else if field.kind === 'cards'}
                  <div class="ctrl-cards-wrap" data-ctrl-cards={field.key}>
                    <strong>{field.label}</strong>
                    {#if field.hint}<small>{field.hint}</small>{/if}
                    <div class="ctrl-subcard-grid">
                      {#each field.cards ?? [] as card (card.id)}
                        <div class="ctrl-subcard">
                          <div class="ctrl-subcard-head">
                            <div>
                              <strong>{card.title}</strong>
                              {#if card.subtitle}<small>{card.subtitle}</small>{/if}
                            </div>
                            {#if card.badge}<span class="ctrl-badge">{card.badge}</span>{/if}
                          </div>
                          {#if card.meterPct !== undefined}
                            <div class="ctrl-meter-track" style="margin-top:0.25rem;">
                              <div
                                class="ctrl-meter-fill {card.meterTone ?? 'accent'}"
                                style="width:{Math.max(0, Math.min(100, Number(card.meterPct)))}%"
                              ></div>
                            </div>
                          {/if}
                          {#if card.onAction}
                            <button
                              type="button"
                              class="ctrl-btn"
                              style="margin-top:0.35rem;"
                              onclick={() => runCardAction(section.id, card.onAction)}
                            >
                              {card.actionLabel ?? 'Run'}
                            </button>
                          {/if}
                        </div>
                      {/each}
                    </div>
                  </div>
                {:else if field.kind === 'json-import'}
                  <div class="ctrl-import-wrap" data-ctrl-import={field.key}>
                    <strong>{field.label}</strong>
                    {#if field.hint}<small>{field.hint}</small>{/if}
                    <div class="ctrl-import-row">
                      <label class="ctrl-btn file-label">
                        Choose .json
                        <input type="file" accept=".json,application/json" hidden onchange={(e) => void onImportFile(section.id, field, e)} />
                      </label>
                      <input
                        type="text"
                        placeholder="Or paste JSON pack here…"
                        value={importDraft[field.key] ?? ''}
                        oninput={(e) => (importDraft = { ...importDraft, [field.key]: e.currentTarget.value })}
                      />
                      <button
                        type="button"
                        class="ctrl-btn"
                        onclick={() => {
                          const raw = importDraft[field.key] ?? '';
                          if (raw.trim()) updateField(section.id, field, raw);
                        }}
                      >
                        Import
                      </button>
                    </div>
                  </div>
                {:else if field.kind === 'json-export'}
                  <div class="ctrl-action-row">
                    <div>
                      <strong>{field.label}</strong>
                      {#if field.hint}<small>{field.hint}</small>{/if}
                    </div>
                    <button type="button" class="ctrl-btn" onclick={() => onExportJson(section.id, field)}>Export JSON</button>
                  </div>
                {:else}
                  <div class="ctrl-action-row">
                    <div>
                      <strong>{field.label}</strong>
                      {#if field.hint}<small>{field.hint}</small>{/if}
                    </div>
                    <button type="button" class="ctrl-btn" onclick={() => runAction(section.id, field)}>Run</button>
                  </div>
                {/if}
              {/each}
            </div>
          {/if}
          {#if feedback[section.id]}
            <p class="ctrl-note">{feedback[section.id]}</p>
          {/if}
        </div>
      </details>
    {/each}
  </div>
{/if}

<style>
  .edition-controls {
    display: grid;
    gap: 0.65rem;
    margin-top: 0.75rem;
  }
  .ctrl-card {
    border: 1px solid var(--line);
    border-radius: var(--r-md, 10px);
    background: color-mix(in srgb, var(--surface, #1d222b) 92%, transparent);
    overflow: hidden;
  }
  .ctrl-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
    padding: 0.6rem 0.85rem;
    cursor: pointer;
    list-style: none;
  }
  .ctrl-head small,
  .ctrl-body small {
    display: block;
    color: var(--muted);
    font-weight: 400;
    font-size: 0.78rem;
  }
  .ctrl-badge {
    font-size: 0.72rem;
    padding: 0.14rem 0.48rem;
    border-radius: 999px;
    border: 1px solid var(--accent, #58a6ff);
    color: var(--accent, #58a6ff);
    white-space: nowrap;
  }
  .ctrl-body {
    border-top: 1px solid var(--line);
    padding: 0.65rem 0.85rem;
    display: grid;
    gap: 0.55rem;
  }
  .ctrl-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .ctrl-fields {
    display: grid;
    gap: 0.5rem;
  }
  .ctrl-toggle {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 0.5rem;
  }
  .ctrl-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(8.5rem, 13rem);
    align-items: center;
    gap: 0.6rem;
  }
  .ctrl-action-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }
  .ctrl-btn {
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg-soft, rgba(255, 255, 255, 0.06));
    color: inherit;
    padding: 0.3rem 0.62rem;
    font-size: 0.8rem;
    cursor: pointer;
  }
  .ctrl-btn.preset {
    border-color: color-mix(in srgb, var(--accent, #58a6ff) 55%, var(--line));
  }
  .ctrl-note {
    margin: 0;
    font-size: 0.8rem;
    color: var(--accent, #7ce38b);
  }
  .ctrl-meter-wrap {
    display: grid;
    gap: 0.22rem;
  }
  .ctrl-meter-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.5rem;
  }
  .ctrl-meter-track {
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    overflow: hidden;
  }
  .ctrl-meter-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--accent, #58a6ff);
  }
  .ctrl-meter-fill.good {
    background: #34d399;
  }
  .ctrl-meter-fill.warn {
    background: #f59e0b;
  }
  .ctrl-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.3rem;
  }
  .ctrl-chip {
    border: 1px solid var(--line);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.05);
    color: inherit;
    padding: 0.2rem 0.55rem;
    font-size: 0.75rem;
    cursor: pointer;
  }
  .ctrl-chip.active {
    border-color: #34d399;
    background: rgba(52, 211, 153, 0.18);
  }
  .ctrl-subcard-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: 0.45rem;
    margin-top: 0.3rem;
  }
  .ctrl-subcard {
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 0.45rem 0.55rem;
    background: rgba(255, 255, 255, 0.03);
  }
  .ctrl-subcard-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.35rem;
  }
  .ctrl-import-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.3rem;
    align-items: center;
  }
  .ctrl-import-row input[type='text'] {
    flex: 1 1 12rem;
    min-width: 0;
  }
  .file-label {
    display: inline-block;
  }
</style>
