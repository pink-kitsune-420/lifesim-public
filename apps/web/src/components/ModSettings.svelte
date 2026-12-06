<script lang="ts">
  import type { SettingDef } from '@lifesim/engine';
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

  function commit(modId: string, def: SettingDef, raw: string | boolean) {
    const key = `${modId}.${def.id}`;
    const reason = session.setSetting(modId, def.id, raw);
    errors = { ...errors, [key]: reason ?? '' };
    saved = reason ? null : key;
  }
</script>

{#if groups.length}
  <div class="settings" data-observer-private>
    {#each groups as g (g.id)}
      <fieldset>
        <legend>{g.name}</legend>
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
</style>
