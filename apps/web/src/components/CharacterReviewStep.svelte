<script lang="ts">
  import { downloadJson } from '../lib/studio/download';
  import type { Pronouns, SettingValue, WorldOptionDef } from '@lifesim/engine';

  let {
    name,
    age,
    pronouns,
    pronounDisplay = '',
    bio,
    sandbox,
    livePortraitUrl,
    selectedBgLabel,
    selectedScenarioLabel,
    traitLabels,
    quirks,
    healthLabels = [],
    bodySummary = '',
    topSkills,
    worldOptions,
    optionValues,
    onExportLook,
    cardJson,
    hasPortrait,
    onOptionChange,
  }: {
    name: string;
    age: number;
    pronouns: Pronouns;
    pronounDisplay?: string;
    bio: string;
    sandbox: boolean;
    livePortraitUrl: string;
    selectedBgLabel: string;
    selectedScenarioLabel: string;
    traitLabels: string[];
    quirks: string[];
    healthLabels?: string[];
    bodySummary?: string;
    topSkills: { id: string; label: string; value: number }[];
    worldOptions: readonly WorldOptionDef[];
    optionValues: Record<string, SettingValue>;
    onExportLook: () => void;
    cardJson: (writing: boolean, includePortrait: boolean) => string;
    hasPortrait: boolean;
    onOptionChange: (id: string, value: SettingValue) => void;
  } = $props();
  let writing = $state(false),
    includePortrait = $state(false),
    peek = $state(false);
  const file = $derived(cardJson(writing, hasPortrait && includePortrait));
  let notice = $state('');
  function exportCard() {
    const stem = (name.trim() || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadJson(stem + '.character.json', file);
    notice = 'Character Card download started.';
  }
</script>

<section class="block summary-card">
  <div class="summary-top">
    <div class="portrait-preview small">
      <img src={livePortraitUrl} alt="" />
    </div>
    <div>
      <h3>{name.trim() || 'Alex'}</h3>
      <p class="meta">
        {age} · {pronounDisplay || pronouns} · {selectedBgLabel} · {selectedScenarioLabel}
        {#if sandbox}<span class="sandbox-tag">Sandbox</span>{/if}
      </p>
      {#if bodySummary}<p class="bio-preview">{bodySummary}</p>{/if}
      {#if bio.trim()}<p class="bio-preview">{bio.trim()}</p>{/if}
    </div>
  </div>

  {#if traitLabels.length || quirks.length || healthLabels.length}
    <div class="chips">
      {#each traitLabels as label, idx (`${label}-${idx}`)}
        <span class="pill trait">{label}</span>
      {/each}
      {#each healthLabels as hl (hl)}
        <span class="pill">{hl}</span>
      {/each}
      {#each quirks as q (q)}
        <span class="pill">{q}</span>
      {/each}
    </div>
  {/if}

  <div class="summary-stats">
    {#each topSkills as sk (sk.id)}
      <div class="stat-chip"><span>{sk.label}</span><b>{sk.value}</b></div>
    {/each}
  </div>

  <fieldset class="card-share">
    <legend>Save a copy</legend>
    <p id="card-explainer">
      The Character Card includes name, age, game pronouns, appearance, outfit and starting choices. It leaves out gender identity, custom pronoun
      display, private anatomy settings, health settings and mod fields.
    </p>
    <label><input type="checkbox" bind:checked={writing} /> Include biography, quirks, appearance notes and voice notes</label>
    {#if hasPortrait}
      <label><input type="checkbox" bind:checked={includePortrait} /> Include custom portrait</label>
    {/if}
    <details bind:open={peek}>
      <summary>Preview card JSON</summary>
      {#if peek}<textarea aria-label="Character Card JSON" readonly rows="7" value={file}></textarea>{/if}
    </details>
    <button type="button" class="ghost" aria-describedby="card-explainer" onclick={exportCard}>Export Character Card (.json)</button>
    {#if notice}<p role="status">{notice}</p>{/if}
    <hr />
    <p id="look-explainer">
      For Animation Lab, save just the appearance and shareable outfit controls. This preset omits name, pronouns, notes, portrait and game settings.
    </p>
    <button type="button" class="ghost" aria-describedby="look-explainer" onclick={onExportLook}>Export appearance only</button>
  </fieldset>
</section>

{#if worldOptions.length}
  <section class="block">
    <h3>World options</h3>
    <div class="row-2">
      {#each worldOptions as opt (opt.id)}
        <label>
          <span>{opt.label}</span>
          {#if opt.type === 'select'}
            <select value={String(optionValues[opt.id] ?? opt.default)} onchange={(e) => onOptionChange(opt.id, e.currentTarget.value)}>
              {#each opt.options ?? [] as c (c.value)}
                <option value={c.value}>{c.label}</option>
              {/each}
            </select>
          {:else if opt.type === 'boolean'}
            <input
              type="checkbox"
              checked={Boolean(optionValues[opt.id] ?? opt.default)}
              onchange={(e) => onOptionChange(opt.id, e.currentTarget.checked)}
            />
          {/if}
        </label>
      {/each}
    </div>
  </section>
{/if}

<style>
  .block {
    display: grid;
    gap: 0.65rem;
  }
  .block h3 {
    margin: 0;
    font-size: var(--t-sm);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .row-2 {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.75rem;
  }
  label {
    display: grid;
    gap: 0.3rem;
    min-width: 0;
  }
  label > span {
    font-size: var(--t-xs);
    color: var(--muted);
    font-weight: 600;
  }
  select {
    width: 100%;
    min-width: 0;
    min-height: 2.35rem;
    padding: 0.42rem 0.65rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .summary-card {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 1rem;
    gap: 0.75rem;
  }
  .summary-top {
    display: flex;
    gap: 0.9rem;
    align-items: center;
  }
  .summary-top h3 {
    font-size: var(--t-lg);
    text-transform: none;
    letter-spacing: 0;
    color: var(--paper);
  }
  .portrait-preview {
    width: 5.5rem;
    height: 5.5rem;
    border-radius: 50%;
    overflow: hidden;
    border: 2px solid var(--sodium);
    background: var(--sunken);
    display: grid;
    place-items: center;
    flex: none;
  }
  .portrait-preview.small {
    width: 4rem;
    height: 4rem;
  }
  .portrait-preview img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .meta {
    margin: 0.15rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .bio-preview {
    margin: 0.4rem 0 0;
    font-size: var(--t-sm);
    line-height: 1.45;
  }
  .sandbox-tag {
    margin-left: 0.4rem;
    padding: 0.1rem 0.4rem;
    border-radius: 999px;
    background: var(--sodium-dim);
    color: var(--sodium);
    font-weight: 700;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .pill {
    font-size: var(--t-xs);
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
  }
  .pill.trait {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .summary-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .stat-chip {
    display: inline-flex;
    gap: 0.4rem;
    padding: 0.25rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
  }
  .card-share {
    min-width: 0;
    margin: 0.4rem 0 0;
    padding: 0.8rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    color: var(--paper);
  }
  .card-share legend {
    font-weight: 720;
    padding: 0 0.25rem;
  }
  .card-share p {
    line-height: 1.5;
    margin: 0 0 0.6rem;
    font-size: 0.91rem;
  }
  .card-share hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 1rem 0;
  }
  .card-share label {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    min-height: 2.6rem;
    font-size: 0.91rem;
  }
  .card-share input {
    flex: none;
    width: 1.12rem;
    height: 1.12rem;
    margin: 0;
  }
  .card-share summary {
    cursor: pointer;
    padding: 0.6rem 0;
    font-weight: 650;
  }
  .card-share details {
    margin: 0 0 0.25rem;
  }
  .card-share textarea {
    display: block;
    width: 100%;
    box-sizing: border-box;
    resize: vertical;
    padding: 0.5rem;
    color: var(--paper);
    background: var(--raised);
    border: 1px solid var(--line);
    font-family: monospace;
  }
  .card-share :focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }
  .card-share [role='status'] {
    margin: 0.5rem 0 0;
  }
  .card-share button {
    max-width: 100%;
    white-space: normal;
    min-height: 44px;
  }
  .ghost {
    min-height: 2.5rem;
    padding: 0.4rem 0.9rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-weight: 650;
    cursor: pointer;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
  }
</style>
