<script lang="ts">
  import type { SettingDef } from '@lifesim/engine';
  import { AI_PROVIDER_PRESETS, fetchAvailableModels, type AIProviderPreset } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  // Settings of the mods in the running game (or the title-screen preview), grouped by mod.
  const groups = $derived.by(() => {
    session.version;
    const content = session.game?.content ?? session.preview.content;
    return content.mods
      .map((m) => ({ id: m.id, name: m.name, defs: content.settingDefs(m.id), values: content.settings(m.id) }))
      .filter((g) => g.defs.length > 0);
  });

  let errors = $state<Record<string, string>>({});
  let saved = $state<string | null>(null);
  let presetNote = $state('');
  let fetchingModels = $state(false);
  let discoveredModels = $state<string[]>([]);
  let modelStatus = $state('');

  function commit(modId: string, def: SettingDef, raw: string | boolean) {
    const key = `${modId}.${def.id}`;
    const reason = session.setSetting(modId, def.id, raw);
    errors = { ...errors, [key]: reason ?? '' };
    saved = reason ? null : key;
  }

  function applyPreset(p: AIProviderPreset) {
    session.setSetting('ai', 'enabled', true);
    session.setSetting('ai', 'endpoint', p.endpoint);
    session.setSetting('ai', 'size', p.size);
    session.setSetting('ai', 'structured', p.structured);
    if (p.defaultModel) session.setSetting('ai', 'model', p.defaultModel);
    else if (p.kind === 'local') session.setSetting('ai', 'model', '');
    presetNote = `${p.label}: ${p.note}${p.needsKey ? ' Enter your API key below (stays in this browser only).' : ''}`;
    discoveredModels = [];
    modelStatus = '';
  }

  async function discoverModels(endpoint: string, apiKey: string) {
    if (fetchingModels) return;
    fetchingModels = true;
    modelStatus = 'Querying /models…';
    try {
      const res = await fetchAvailableModels(endpoint, apiKey);
      discoveredModels = res.models;
      modelStatus = res.message;
    } finally {
      fetchingModels = false;
    }
  }
</script>

{#if groups.length}
  <div class="settings" data-observer-private>
    {#each groups as g (g.id)}
      <fieldset>
        <legend>{g.name}</legend>
        {#if g.id === 'ai'}
          <div class="ai-presets">
            <span class="preset-label">Quick provider presets (local &amp; optional cloud)</span>
            <div class="preset-chips">
              {#each AI_PROVIDER_PRESETS as p (p.id)}
                <button
                  type="button"
                  class="preset-chip"
                  class:active={String(g.values.endpoint ?? '').replace(/\/+$/, '') === p.endpoint}
                  title={p.note}
                  onclick={() => applyPreset(p)}
                >
                  {p.label}
                  <small>{p.kind === 'local' ? 'local' : 'cloud'}</small>
                </button>
              {/each}
            </div>
            {#if presetNote}<p class="help ok">{presetNote}</p>{/if}
            <div class="fetch-row">
              <button
                type="button"
                class="fetch-btn"
                disabled={fetchingModels}
                onclick={() => void discoverModels(String(g.values.endpoint ?? ''), String(g.values.apiKey ?? ''))}
              >
                {fetchingModels ? 'Fetching models…' : 'Fetch available models'}
              </button>
              {#if discoveredModels.length}
                <select
                  aria-label="Pick a discovered model"
                  value={String(g.values.model ?? '')}
                  onchange={(e) => session.setSetting('ai', 'model', e.currentTarget.value)}
                >
                  <option value="">Choose a model ({discoveredModels.length})…</option>
                  {#each discoveredModels as m (m)}
                    <option value={m}>{m}</option>
                  {/each}
                </select>
              {/if}
            </div>
            {#if modelStatus}<p class="help">{modelStatus}</p>{/if}
          </div>
        {/if}
        {#each g.defs as d (d.id)}
          {@const key = `${g.id}.${d.id}`}
          <div class="row">
            {#if d.type === 'boolean'}
              <label class="check">
                <input type="checkbox" checked={!!g.values[d.id]} onchange={(e) => commit(g.id, d, e.currentTarget.checked)} />
                <span>{d.label}</span>
              </label>
            {:else}
              <label for="set-{key}">{d.label}</label>
              {#if d.type === 'select'}
                <select id="set-{key}" value={String(g.values[d.id])} onchange={(e) => commit(g.id, d, e.currentTarget.value)}>
                  {#each d.options ?? [] as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
                </select>
              {:else}
                <input
                  id="set-{key}"
                  type={d.type === 'secret' ? 'password' : d.type === 'number' ? 'number' : 'text'}
                  value={String(g.values[d.id])}
                  placeholder={d.placeholder}
                  autocomplete="off"
                  spellcheck="false"
                  aria-invalid={!!errors[key]}
                  aria-describedby="help-{key}"
                  onchange={(e) => commit(g.id, d, e.currentTarget.value)}
                />
              {/if}
            {/if}
            <p class="help" id="help-{key}">
              {#if errors[key]}<span class="error">{errors[key]}</span>
              {:else if saved === key}<span class="ok">Saved.</span>
              {:else if d.description}{d.description}{/if}
            </p>
          </div>
        {/each}
        <button class="reset" type="button" onclick={() => session.resetSettings(g.id)}>Reset to defaults</button>
      </fieldset>
    {/each}
  </div>
{:else}
  <p class="muted">None of the loaded mods have settings.</p>
{/if}

<style>
  fieldset {
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.75rem 1rem 1rem;
    margin: 0 0 1rem;
  }
  legend {
    font-weight: 700;
    padding: 0 0.3rem;
  }
  .row {
    margin-bottom: 0.75rem;
  }
  label {
    display: block;
    font-size: var(--t-sm);
    margin-bottom: 0.25rem;
  }
  .check {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }
  input:not([type='checkbox']),
  select {
    width: 100%;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.45rem 0.6rem;
  }
  input[aria-invalid='true'] {
    border-color: var(--bad);
  }
  .help {
    margin: 0.25rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
    min-height: 1em;
  }
  .error {
    color: var(--bad);
  }
  .ok {
    color: var(--good);
  }
  .reset {
    background: none;
    border: 0;
    padding: 0;
    color: var(--muted);
    text-decoration: underline;
    font-size: var(--t-sm);
  }
  .muted {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .ai-presets {
    display: grid;
    gap: 0.45rem;
    margin-bottom: 0.85rem;
    padding: 0.6rem 0.7rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .preset-label {
    font-size: var(--t-xs);
    color: var(--muted);
    font-weight: 650;
  }
  .preset-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .preset-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.22rem 0.55rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .preset-chip small {
    color: var(--muted);
    font-size: 0.66rem;
  }
  .preset-chip:hover,
  .preset-chip.active {
    border-color: var(--sodium);
  }
  .preset-chip.active {
    background: var(--sodium);
    color: #1c2029;
    font-weight: 700;
  }
  .preset-chip.active small {
    color: #1c2029;
  }
  .fetch-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    align-items: center;
  }
  .fetch-btn {
    min-height: 2.1rem;
    padding: 0.25rem 0.7rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .fetch-btn:hover:enabled {
    border-color: var(--sodium);
  }
  .fetch-row select {
    flex: 1 1 12rem;
    width: auto;
  }
</style>
